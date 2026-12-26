"""DDL and DML helpers for the tables of events of these tests.

Opens write connections directly via the backend registry.
The API is NOT used here — this is raw DDL/DML.

Columns: user_id, timestamp, event_name, properties

Insertion policy
----------------
- Databricks MUST go through UC volume staging (Parquet → COPY INTO).
  Direct row-by-row INSERT is forbidden — it is orders of magnitude too slow.
  Credentials must include catalog, schema, and staging_volume.
- All other backends receive batches of 500 rows.
"""

from __future__ import annotations

import contextlib
from collections.abc import Generator
from typing import Any

from services.analytics.backends import get_backend
from services.analytics.backends.base import DatabaseBackend
from services.analytics.tests.engines.dataset import EventRow

# ---------------------------------------------------------------------------
# Per-dialect CREATE TABLE statements
# ---------------------------------------------------------------------------

_CREATE = {
    "duckdb": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    VARCHAR,
            timestamp  TIMESTAMP,
            event_name VARCHAR,
            properties JSON
        )
    """,
    "sqlite": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    TEXT,
            timestamp  TEXT,
            event_name TEXT,
            properties TEXT
        )
    """,
    # PostgreSQL: JSONB so properties->>'key' operator works (see sql_builder.py "postgres" dialect)
    "postgres": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    VARCHAR,
            timestamp  TIMESTAMP,
            event_name VARCHAR,
            properties JSONB
        )
    """,
    "clickhouse": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    String,
            timestamp  DateTime,
            event_name String,
            properties String
        ) ENGINE = MergeTree()
        ORDER BY (timestamp, user_id)
    """,
    # Snowflake: VARIANT so json_extract works via col:key::STRING syntax (see sql_builder.py)
    "snowflake": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    VARCHAR,
            timestamp  TIMESTAMP_NTZ,
            event_name VARCHAR,
            properties VARIANT
        )
    """,
    "databricks": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    STRING,
            timestamp  TIMESTAMP,
            event_name STRING,
            properties STRING
        )
    """,
    "bigquery": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    STRING,
            timestamp  TIMESTAMP,
            event_name STRING,
            properties JSON
        )
    """,
}

# How a row is written where properties are not plain text.
_ROW = {
    "postgres": "(?, ?, ?, ?::jsonb)",
    "bigquery": "(?, TIMESTAMP(?), ?, PARSE_JSON(?))",
}
_ROWS = {
    "snowflake": "SELECT column1, column2, column3, PARSE_JSON(column4) FROM VALUES"
}


@contextlib.contextmanager
def events_loaded(
    engine: str, credentials: dict, table: str, events: list[EventRow]
) -> Generator[None]:
    """These events, in a table of their own, for the time of the block."""
    backend = get_backend(engine)

    def run(*steps) -> None:
        # DuckDB lets the API read the file only once this connection is closed.
        conn = backend.open(backend.parse_credentials(credentials), read_only=False)
        try:
            for step in steps:
                step(backend, conn, table)
        finally:
            conn.close()

    run(
        drop_table,
        create_table,
        lambda *into: insert_rows(*into, events, cred_dict=credentials),
    )
    yield
    run(drop_table)


def create_table(backend: DatabaseBackend, conn: Any, table: str) -> None:
    dialect = backend.dialect_name
    if dialect not in _CREATE:
        raise ValueError(f"No CREATE TABLE template for dialect {dialect!r}")
    backend.execute(conn, _CREATE[dialect].format(table=table), None)


def insert_rows(
    backend: DatabaseBackend,
    conn: Any,
    table: str,
    events: list[EventRow],
    cred_dict: dict | None = None,
) -> None:
    """Insert all these events into the table.

    Databricks MUST supply cred_dict with catalog / schema / staging_volume so
    data is staged via a UC volume (Parquet → COPY INTO).  Direct row-by-row
    INSERT is explicitly forbidden for Databricks — raise early rather than
    silently run for minutes.
    """
    dialect = backend.dialect_name

    if dialect == "databricks":
        if not cred_dict:
            raise ValueError(
                "Databricks insert_rows requires cred_dict with catalog, schema, "
                "and staging_volume.  Direct row-by-row INSERT is forbidden."
            )
        _insert_rows_databricks_volume(backend, conn, table, events, cred_dict)
        return

    row = _ROW.get(dialect, "(?, ?, ?, ?)")
    rows = _ROWS.get(dialect, "VALUES")
    for start in range(0, len(events), 500):
        batch = events[start : start + 500]
        backend.execute(
            conn,
            f"INSERT INTO {table} (user_id, timestamp, event_name, properties) "
            f"{rows} {', '.join([row] * len(batch))}",
            [value for event in batch for value in event.values()],
        )


def _insert_rows_databricks_volume(
    backend: DatabaseBackend,
    conn: Any,
    table: str,
    events: list[EventRow],
    cred_dict: dict,
) -> None:
    """Fast Databricks bulk insert via Unity Catalog volume staging.

    1. Serialise the events to Parquet in memory using pyarrow.
    2. PUT the Parquet file to /Volumes/{catalog}/{schema}/{staging_volume}/{table}.parquet
       via the SQL connector staging PUT (no Files API token scope required).
    3. COPY INTO the table from the volume path.

    Raises ValueError if catalog / schema / staging_volume are missing — there is
    no row-by-row fallback.
    """
    catalog = cred_dict.get("catalog")
    schema = cred_dict.get("schema") or cred_dict.get("schema_name")
    staging_volume = cred_dict.get("staging_volume")

    if not (catalog and schema and staging_volume):
        raise ValueError(
            f"Databricks seeding requires catalog, schema, and staging_volume in "
            f"credentials (got catalog={catalog!r}, schema={schema!r}, "
            f"staging_volume={staging_volume!r}).  "
            f"Add them to connections.yaml under databricks.credentials."
        )

    import io

    import databricks.sql as dsql
    import pyarrow as pa
    import pyarrow.parquet as pq

    host = cred_dict["host"]
    http_path = cred_dict["http_path"]
    token = cred_dict["token"]
    volume_path = f"/Volumes/{catalog}/{schema}/{staging_volume}/{table}.parquet"

    # --- Build Parquet in memory ---
    buf = io.BytesIO()
    pq.write_table(pa.Table.from_pylist(events), buf)
    buf.seek(0)

    # --- PUT via SQL connector staging (no Files API scope required) ---
    staging_conn = dsql.connect(
        server_hostname=host,
        http_path=http_path,
        access_token=token,
        staging_allowed_local_path="/tmp",
    )
    staging_cursor = staging_conn.cursor()
    try:
        staging_cursor.execute(
            f"PUT '__input_stream__' INTO '{volume_path}' OVERWRITE",
            input_stream=buf,
        )
    finally:
        staging_cursor.close()
        staging_conn.close()

    # --- COPY INTO ---
    # Parquet preserves column names; CAST timestamp string to TIMESTAMP at load time.
    copy_sql = f"""
        COPY INTO {table}
        FROM (
            SELECT user_id, CAST(timestamp AS TIMESTAMP), event_name, properties
            FROM '{volume_path}'
        )
        FILEFORMAT = PARQUET
        COPY_OPTIONS ('force' = 'true')
    """
    backend.execute(conn, copy_sql, None)


def drop_table(backend: DatabaseBackend, conn: Any, table: str) -> None:
    backend.execute(conn, f"DROP TABLE IF EXISTS {table}", None)

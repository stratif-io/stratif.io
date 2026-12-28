"""DDL and DML helpers for the tables of events of these tests.

Opens write connections directly via the backend registry.
The API is NOT used here — this is raw DDL/DML.

Columns: user_id, timestamp, event_name, properties

The rows go in batches of 500. Databricks takes 255 parameters at most in a query: its
rows are written in the text, which a loader of tests can do.
"""

from __future__ import annotations

import contextlib
import re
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
    "mysql": """
        CREATE TABLE IF NOT EXISTS {table} (
            user_id    VARCHAR(255),
            timestamp  DATETIME,
            event_name VARCHAR(255),
            properties JSON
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
    "databricks": "(?, CAST(? AS TIMESTAMP), ?, ?)",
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

    run(drop_table, create_table, lambda *into: insert_rows(*into, events))
    yield
    run(drop_table)


def create_table(backend: DatabaseBackend, conn: Any, table: str) -> None:
    dialect = backend.dialect_name
    if dialect not in _CREATE:
        raise ValueError(f"No CREATE TABLE template for dialect {dialect!r}")
    backend.execute(conn, _CREATE[dialect].format(table=table), None)


def insert_rows(
    backend: DatabaseBackend, conn: Any, table: str, events: list[EventRow]
) -> None:
    dialect = backend.dialect_name
    row = _ROW.get(dialect, "(?, ?, ?, ?)")
    rows = _ROWS.get(dialect, "VALUES")
    for start in range(0, len(events), 500):
        batch = events[start : start + 500]
        values = [value for event in batch for value in event.values()]
        query = (
            f"INSERT INTO {table} (user_id, timestamp, event_name, properties) "
            f"{rows} {', '.join([row] * len(batch))}"
        )
        if dialect == "databricks":
            query, values = _with_its_values(backend, query, values), []
        backend.execute(conn, query, values)


def _with_its_values(backend: DatabaseBackend, query: str, values: list) -> str:
    texts = iter(values)
    return re.sub(r"\?", lambda _: backend.text(next(texts)), query)


def drop_table(backend: DatabaseBackend, conn: Any, table: str) -> None:
    backend.execute(conn, f"DROP TABLE IF EXISTS {table}", None)


def steps(engine: str, script: str) -> list[str]:
    """The statements of a script, as this engine wants them."""
    if engine in ("snowflake", "databricks"):
        # Their reference knows NOT NULL, and no NULL after a type.
        script = re.sub(r"\b(VARCHAR|TIMESTAMP|INTEGER|FLOAT) NULL\b", r"\1", script)
    if engine == "databricks":
        # No text without a length but STRING, and typed dates.
        script = re.sub(r"\bVARCHAR\b", "STRING", script)
        script = re.sub(r"'(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)'", r"TIMESTAMP'\1'", script)
        script = re.sub(r"'(\d{4}-\d\d-\d\d)'", r"DATE'\1'", script)
    return [step for step in script.split(";") if step.strip()]

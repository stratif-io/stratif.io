"""PostgreSQL database backend."""

from __future__ import annotations

import contextlib
import re
from itertools import cycle
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    infer_type,
    percent_params,
    pick_events_table,
    quoted,
    sample_property_types,
    suggest_fields,
    tables_of,
    text_as_it_is,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.postgresql.credentials import PostgreSQLCredentials

# How long to wait for a server that does not answer.
CONNECT_SECONDS = 10
# A connection answers one query at a time, and a page asks about ten of them.
CONNECTIONS = 4


class PostgreSQLBackend:
    def __init__(self) -> None:
        self._turn = cycle(range(CONNECTIONS))

    @property
    def dialect_name(self) -> str:
        return "postgres"

    @property
    def identifier_quote_char(self) -> str:
        return '"'

    @property
    def use_pool(self) -> bool:
        return True

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> PostgreSQLCredentials:
        return PostgreSQLCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = PostgreSQLCredentials.model_validate(credentials.model_dump())
        ssl = f"?sslmode={creds.sslmode}" if creds.sslmode else ""
        return f"postgresql://{creds.user}:****@{creds.host}:{creds.port}/{creds.database}{ssl}"

    def open(self, credentials: BaseModel, read_only: bool = True) -> Any:
        import psycopg2

        creds = PostgreSQLCredentials.model_validate(credentials.model_dump())
        kwargs: dict = {
            "host": creds.host,
            "port": creds.port,
            "dbname": creds.database,
            "user": creds.user,
            "password": creds.password,
            "connect_timeout": CONNECT_SECONDS,
            # Whoever looks after the server sees who sends these queries.
            "application_name": "stratif.io",
        }
        if creds.sslmode:
            kwargs["sslmode"] = creds.sslmode
        conn = psycopg2.connect(**kwargs)
        conn.set_session(readonly=read_only, autocommit=True)
        # It compiles what looks heavy, and that lasts longer than most of our queries.
        # What only looks like PostgreSQL may not know the word.
        with contextlib.suppress(psycopg2.Error), conn.cursor() as cursor:
            cursor.execute("SET jit = off")
        return conn

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "postgres", next(self._turn))

    def is_connection_error(self, exc: Exception) -> bool:
        try:
            from psycopg2 import InterfaceError, OperationalError
            from psycopg2.extensions import QueryCanceledError
        except ImportError:
            return False
        # That one is the time limit of the server: it still answers.
        return isinstance(exc, (OperationalError, InterfaceError)) and not isinstance(
            exc, QueryCanceledError
        )

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT * FROM {table_expr} LIMIT 0")
                return frozenset(d[0] for d in cursor.description or [])
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return frozenset()

    def table_exists(self, conn: Any, table_name: str) -> bool:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f'SELECT 1 FROM "{table_name}" LIMIT 1')
                return True
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return False

    def get_tables(self, conn: Any) -> list[str]:
        cursor = conn.cursor()
        try:
            cursor.execute(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public' ORDER BY 1"
            )
            return [r[0] for r in cursor.fetchall()]
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT * FROM {self.table_expr(table)} LIMIT 0")
                return [d[0] for d in cursor.description or []]
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return []

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        cursor = conn.cursor()
        try:
            if schema is None:
                cursor.execute(
                    "SELECT schema_name FROM information_schema.schemata "
                    "WHERE schema_name <> 'information_schema' "
                    "AND schema_name !~ '^pg_' ORDER BY 1"
                )
                rows = cursor.fetchall()
                return [
                    {"name": r[0], "full_name": r[0], "kind": "schema"} for r in rows
                ]
            cursor.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = %s ORDER BY 1",
                [schema],
            )
            rows = cursor.fetchall()
            return [
                {"name": r[0], "full_name": f"{schema}.{r[0]}", "kind": "table"}
                for r in rows
            ]
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def read_tables(self, conn: Any) -> list[TableInfo]:
        # Not information_schema: it lists the parts of a partitioned table too.
        relations = """
            FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace
            WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT c.relispartition
            AND n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'
            AND has_schema_privilege(n.oid, 'USAGE')
            AND has_table_privilege(c.oid, 'SELECT')
        """
        columns = self.execute(
            conn,
            f"""
            SELECT r.nspname, r.relname, a.attname, format_type(a.atttypid, a.atttypmod)
            FROM (SELECT n.nspname, c.relname, c.oid {relations}) AS r
            JOIN pg_attribute AS a ON a.attrelid = r.oid
            WHERE a.attnum > 0 AND NOT a.attisdropped
            ORDER BY r.nspname, r.relname, a.attnum
            """,
            None,
        )
        links = self.execute(
            conn,
            f"""
            SELECT t.nspname, t.relname, a.attname, o.nspname, o.relname, b.attname
            FROM pg_constraint AS k
            JOIN (SELECT n.nspname, c.relname, c.oid {relations}) AS t
                ON t.oid = k.conrelid
            JOIN (SELECT n.nspname, c.relname, c.oid {relations}) AS o
                ON o.oid = k.confrelid
            JOIN pg_attribute AS a ON a.attrelid = t.oid AND a.attnum = k.conkey[1]
            JOIN pg_attribute AS b ON b.attrelid = o.oid AND b.attnum = k.confkey[1]
            WHERE k.contype = 'f' AND cardinality(k.conkey) = 1
            """,
            None,
        )
        here = self.execute(conn, "SELECT current_schema()", None)[0][0]
        return tables_of(columns, links, here)

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        cur1 = conn.cursor()
        try:
            cur1.execute(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public' AND table_type IN ('BASE TABLE','VIEW') ORDER BY table_name"
            )
            tables = [r[0] for r in cur1.fetchall()]
        finally:
            with contextlib.suppress(Exception):
                cur1.close()

        events_table = pick_events_table(tables, events_table_hint)
        if not events_table:
            return SchemaInfo(
                tables=tables,
                events_table="",
                columns=[],
                suggestions={},
                proposed_custom_properties=[],
            )

        cur2 = conn.cursor()
        try:
            cur2.execute(
                "SELECT column_name, data_type FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = %s ORDER BY ordinal_position",
                (events_table,),
            )
            columns = [ColumnInfo(name=r[0], type=r[1]) for r in cur2.fetchall()]
        finally:
            with contextlib.suppress(Exception):
                cur2.close()

        suggestions = suggest_fields(columns)
        core_values = set(suggestions.values())
        proposed: list[dict] = []
        for col in columns:
            if col.name in core_values:
                continue
            sql_type = col.type.upper()
            if any(t in sql_type for t in ("JSON", "JSONB")):
                try:
                    cur_keys = conn.cursor()
                    try:
                        cur_keys.execute(
                            f'SELECT DISTINCT jsonb_object_keys("{col.name}"::jsonb) '
                            f'FROM "{events_table}" WHERE "{col.name}" IS NOT NULL LIMIT 2000'
                        )
                        top_keys = [r[0] for r in cur_keys.fetchall() if r[0]]
                    finally:
                        with contextlib.suppress(Exception):
                            cur_keys.close()
                    for key in top_keys:
                        try:
                            cur_sub = conn.cursor()
                            try:
                                cur_sub.execute(
                                    f"SELECT DISTINCT jsonb_object_keys((\"{col.name}\"::jsonb)->'{key}') "
                                    f'FROM "{events_table}" '
                                    f"WHERE jsonb_typeof((\"{col.name}\"::jsonb)->'{key}') = 'object' LIMIT 2000"
                                )
                                sub_keys = [r[0] for r in cur_sub.fetchall() if r[0]]
                            finally:
                                with contextlib.suppress(Exception):
                                    cur_sub.close()
                        except Exception:
                            sub_keys = []
                        if sub_keys:
                            for sub_key in sub_keys:
                                proposed.append(
                                    {
                                        "name": f"{key}.{sub_key}",
                                        "path": f"{col.name}.{key}.{sub_key}",
                                        "type": "string",
                                    }
                                )
                        else:
                            proposed.append(
                                {
                                    "name": key,
                                    "path": f"{col.name}.{key}",
                                    "type": "string",
                                }
                            )
                except Exception:
                    proposed.append(
                        {"name": col.name, "path": col.name, "type": "string"}
                    )
            else:
                proposed.append(
                    {"name": col.name, "path": col.name, "type": infer_type(sql_type)}
                )

        # Upgrade string-typed JSON properties to number where sampling confirms it
        string_json_props = [
            p for p in proposed if p["type"] == "string" and "." in p["path"]
        ]
        if string_json_props:
            col_name, _ = string_json_props[0]["path"].split(".", 1)
            prop_exprs = {
                p["name"]: self.json_extract_string(col_name, p["name"])
                for p in string_json_props
            }

            def _pg_execute(sql: str):
                try:
                    cur = conn.cursor()
                    cur.execute(sql)
                    return cur.fetchall()
                except Exception:
                    return None
                finally:
                    with contextlib.suppress(Exception):
                        cur.close()

            upgrades = sample_property_types(
                _pg_execute, events_table, prop_exprs, self.to_number
            )
            for p in proposed:
                if p["name"] in upgrades:
                    p["type"] = upgrades[p["name"]]

        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=proposed,
        )

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        if params:
            query = percent_params(query, escapes=False)
        cursor = conn.cursor()
        try:
            cursor.execute(query, params or None)
            if cursor.description is not None:
                return cursor.fetchall()
            return []
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        if params:
            query = percent_params(query, escapes=False)
        cursor = conn.cursor()
        try:
            cursor.execute(query, params or None)
            columns = (
                [desc[0] for desc in cursor.description] if cursor.description else []
            )
            rows = cursor.fetchall()
            return columns, rows
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def table_expr(self, name: str) -> str:
        return quoted(name, '"')

    def build_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        q = '"'
        core = f"{q}{uid_field}{q} AS user_id, {q}{ts_field}{q} AS timestamp, {q}{en_field}{q} AS event_name"
        remapped_src = {uid_field, ts_field, en_field}
        extra_cols = sorted(
            {p["path"].split(".")[0] for p in custom_props if "path" in p}
            - remapped_src
        )
        extras = (
            (", " + ", ".join(f"{q}{c}{q}" for c in extra_cols)) if extra_cols else ""
        )
        return f"(SELECT {core}{extras} FROM {source})"

    def prepend_events_cte(self, cte_body: str, query: str) -> str:
        q = query.strip()
        # Read twice in a query, the events would first be copied, all of them.
        cte_def = f"events AS NOT MATERIALIZED {cte_body}"
        m = re.match(r"(with\s+)", q, re.IGNORECASE)
        if m:
            return q[: m.end()] + cte_def + ", " + q[m.end() :]
        return f"WITH {cte_def} {q}"

    def step(self, name: str, sql: str) -> str:
        return f"{name} AS ({sql})"

    def date_trunc(self, unit: str, col: str) -> str:
        return f"DATE_TRUNC('{unit}', {col})"

    def add_days(self, day: str, days: str) -> str:
        return f"({day} + {days})"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        return definition, ""

    def lead(self, column: str, rows: int, window: str) -> str:
        return f"LEAD({column}, {rows}) OVER ({window})"

    def highest_first(self, expr: str) -> str:
        return f"{expr} DESC NULLS LAST"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"CAST(EXTRACT(DAY FROM ({end}::timestamp - {start}::timestamp)) AS INTEGER)"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"EXTRACT(EPOCH FROM ({end} - {start}))"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        return f"{later} - {earlier} > INTERVAL '{minutes} minutes'"

    def string_concat(self, *parts: str) -> str:
        return " || ".join(parts)

    def text(self, value: str) -> str:
        return text_as_it_is(value)

    def cast_to_text(self, expr: str) -> str:
        return f"CAST({expr} AS TEXT)"

    def nested(self, expr: str | None) -> str:
        return f"CAST({expr or 'NULL'} AS JSONB)"

    def as_timestamp(self, expr: str) -> str:
        return f"CAST({expr} AS TIMESTAMP)"

    def from_epoch(self, seconds: str) -> str:
        return f"to_timestamp({seconds})"

    def contains(self, expr: str) -> str:
        return f"POSITION(LOWER(?) IN LOWER({self.cast_to_text(expr)})) > 0"

    def to_number(self, expr: str) -> str:
        # A cast stops at a text that is not a number. This path gives NULL instead,
        # and a pattern that checks the text first is eight times slower.
        text = f"TO_JSONB({self.cast_to_text(expr)})"
        number = f"JSONB_PATH_QUERY_FIRST({text}, '$.double()', '{{}}', TRUE)"
        return f"CAST({number} AS DOUBLE PRECISION)"

    def json_extract_string(self, col: str, key: str) -> str:
        parts = key.split(".")
        if len(parts) == 1:
            return f"{col}->>'{key}'"
        path = ", ".join(f"'{part}'" for part in parts)
        return f"{col}#>>ARRAY[{path}]"

    def extract_hour(self, col: str) -> str:
        return f"CAST(EXTRACT(HOUR FROM {col}) AS INTEGER)"

    def extract_day_of_week(self, col: str) -> str:
        return f"CAST(EXTRACT(DOW FROM {col}) AS INTEGER)"

    def extract_year(self, col: str) -> str:
        return f"CAST(EXTRACT(YEAR FROM {col}) AS INTEGER)"

    def extract_month(self, col: str) -> str:
        return f"CAST(EXTRACT(MONTH FROM {col}) AS INTEGER)"

    def extract_week(self, col: str) -> str:
        return f"CAST(EXTRACT(WEEK FROM {col}) AS INTEGER)"

    def extract_quarter(self, col: str) -> str:
        return f"CAST(EXTRACT(QUARTER FROM {col}) AS INTEGER)"

"""Snowflake database backend."""

from __future__ import annotations

import contextlib
import re
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    finite,
    infer_type,
    percent_params,
    pick_events_table,
    quoted,
    suggest_fields,
    tables_of,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.snowflake.credentials import SnowflakeCredentials


class SnowflakeBackend:
    @property
    def dialect_name(self) -> str:
        return "snowflake"

    @property
    def identifier_quote_char(self) -> str:
        return '"'

    @property
    def use_pool(self) -> bool:
        return True

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> SnowflakeCredentials:
        return SnowflakeCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = SnowflakeCredentials.model_validate(
            credentials.model_dump(by_alias=True)
        )
        role_part = f"&role={creds.role}" if creds.role else ""
        return (
            f"snowflake://{creds.user}:****@{creds.account}"
            f"/{creds.database}/{creds.schema_}"
            f"?warehouse={creds.warehouse}{role_part}"
        )

    def open(self, credentials: BaseModel, read_only: bool = True) -> Any:
        import snowflake.connector

        creds = SnowflakeCredentials.model_validate(
            credentials.model_dump(by_alias=True)
        )
        kwargs: dict = {
            "account": creds.account,
            "user": creds.user,
            "password": creds.password,
            "warehouse": creds.warehouse,
            "database": creds.database,
            "schema": creds.schema_,
            "login_timeout": 30,  # the connector would retry for 5 minutes
        }
        if creds.role:
            kwargs["role"] = creds.role
        if creds.host:
            kwargs["host"] = creds.host
        if creds.port:
            kwargs["port"] = creds.port
        if creds.protocol:
            kwargs["protocol"] = creds.protocol
        return snowflake.connector.connect(**kwargs)

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "snowflake")

    def is_connection_error(self, exc: Exception) -> bool:
        from snowflake.connector.errors import DatabaseError, Error, OperationalError

        if isinstance(exc, DatabaseError) and not isinstance(exc, OperationalError):
            # Snowflake has answered: about the session, or about the query.
            return str(exc.sqlstate).startswith("08") or 390100 <= exc.errno < 390200
        return isinstance(exc, Error)

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT * FROM {table_expr} LIMIT 0")
                return frozenset(d[0].lower() for d in cursor.description or [])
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
            cursor.execute("SHOW TABLES")
            return [r[1] for r in cursor.fetchall()]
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
                cursor.execute("SHOW SCHEMAS")
                rows = cursor.fetchall()
                return [
                    {"name": r[1], "full_name": r[1], "kind": "schema"}
                    for r in rows
                    if r[1].upper() != "INFORMATION_SCHEMA"
                ]
            cursor.execute(f'SHOW TABLES IN SCHEMA "{schema}"')
            rows = cursor.fetchall()
            return [
                {"name": r[1], "full_name": f"{schema}.{r[1]}", "kind": "table"}
                for r in rows
            ]
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def read_tables(self, conn: Any) -> list[TableInfo]:
        columns = self.execute(
            conn,
            "SELECT table_schema, table_name, column_name, data_type "
            "FROM information_schema.columns "
            "WHERE table_schema <> 'INFORMATION_SCHEMA' "
            "ORDER BY table_schema, table_name, ordinal_position",
            None,
        )
        here = self.execute(conn, "SELECT current_schema()", None)[0][0]
        return tables_of(columns, [], here)

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        tables = self.get_tables(conn)
        events_table = pick_events_table(tables, events_table_hint)
        if not events_table:
            return SchemaInfo(
                tables=tables,
                events_table="",
                columns=[],
                suggestions={},
                proposed_custom_properties=[],
            )
        cursor = conn.cursor()
        try:
            cursor.execute(
                "SELECT column_name, data_type FROM information_schema.columns "
                "WHERE table_name = %s ORDER BY ordinal_position",
                (events_table,),
            )
            # The exact names: queries quote them, and "user_id" is not "USER_ID".
            columns = [ColumnInfo(name=r[0], type=r[1]) for r in cursor.fetchall()]
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

        suggestions = suggest_fields(columns)
        core_values = set(suggestions.values())
        proposed: list[dict] = []
        for col in columns:
            if col.name in core_values:
                continue
            sql_type = col.type.upper()
            if "VARIANT" in sql_type or "OBJECT" in sql_type:
                # Sample a few rows and collect top-level JSON keys in Python.
                # Avoids LATERAL FLATTEN, which is slow / buggy on fakesnow.
                import json as _json

                # Whether every value that was read is a number.
                keys: dict[str, bool] = {}
                try:
                    cur_s = conn.cursor()
                    try:
                        cur_s.execute(
                            f'SELECT "{col.name}" FROM "{events_table}" '
                            f'WHERE "{col.name}" IS NOT NULL LIMIT 50'
                        )
                        for (val,) in cur_s.fetchall():
                            if val is None:
                                continue
                            obj = val if isinstance(val, dict) else _json.loads(val)
                            if not isinstance(obj, dict):
                                continue
                            for key, said in obj.items():
                                is_number = type(said) in (int, float)
                                if said is not None:
                                    keys[key] = keys.get(key, True) and is_number
                    finally:
                        with contextlib.suppress(Exception):
                            cur_s.close()
                except Exception:
                    keys = {}
                if keys:
                    for key in sorted(keys):
                        proposed.append(
                            {
                                "name": key,
                                "path": f"{col.name}.{key}",
                                "type": "number" if keys[key] else "string",
                            }
                        )
                else:
                    proposed.append(
                        {"name": col.name.lower(), "path": col.name, "type": "string"}
                    )
            else:
                proposed.append(
                    {
                        "name": col.name.lower(),
                        "path": col.name,
                        "type": infer_type(sql_type),
                    }
                )

        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=proposed,
        )

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        if params:
            query = percent_params(query)
        cursor = conn.cursor()
        try:
            cursor.execute(query, params or None)
            return cursor.fetchall()
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        if params:
            query = percent_params(query)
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
        # In two steps: Snowflake lets a step read itself, so a first step called
        # events could not read a table called EVENTS.
        cte_def = (
            f"renamed_events AS {cte_body}, events AS (SELECT * FROM renamed_events)"
        )
        m = re.match(r"(with\s+)", q, re.IGNORECASE)
        if m:
            return q[: m.end()] + cte_def + ", " + q[m.end() :]
        return f"WITH {cte_def} {q}"

    def date_trunc(self, unit: str, col: str) -> str:
        return f"DATE_TRUNC('{unit}', {col})"

    def add_days(self, day: str, days: str) -> str:
        return f"({day} + {days})"

    def lead(self, column: str, rows: int, window: str) -> str:
        return f"LEAD({column}, {rows}) OVER ({window})"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"DATEDIFF('day', {start}, {end})"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"DATEDIFF('second', {start}, {end})"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        # DATEDIFF counts the minutes of the clock, and not those that went by.
        return f"{later} > DATEADD('minute', {minutes}, {earlier})"

    def string_concat(self, *parts: str) -> str:
        return " || ".join(parts)

    def text(self, value: str) -> str:
        return text_with_escapes(value)

    def cast_to_text(self, expr: str) -> str:
        return f"{expr}::string"

    def as_timestamp(self, expr: str) -> str:
        return f"CAST({expr} AS TIMESTAMP_NTZ)"

    def from_epoch(self, seconds: str) -> str:
        return f"TO_TIMESTAMP_NTZ({seconds})"

    def contains(self, expr: str) -> str:
        return f"POSITION(LOWER(?) IN LOWER({self.cast_to_text(expr)})) > 0"

    def to_number(self, expr: str) -> str:
        # The TRY_ functions only read texts.
        return finite(f"TRY_TO_DOUBLE({self.cast_to_text(expr)})")

    def json_extract_string(self, col: str, key: str) -> str:
        return f"{col}:{key}::string"

    def extract_hour(self, col: str) -> str:
        return f"EXTRACT(HOUR FROM {col})"

    def extract_day_of_week(self, col: str) -> str:
        # From 1 for Monday to 7 for Sunday, when DAYOFWEEK depends on the account.
        # The driver would read a "%" as a value.
        return f"MOD(DAYOFWEEKISO({col}), 7)"

    def extract_year(self, col: str) -> str:
        return f"EXTRACT(YEAR FROM {col})"

    def extract_month(self, col: str) -> str:
        return f"EXTRACT(MONTH FROM {col})"

    def extract_week(self, col: str) -> str:
        return f"EXTRACT(WEEK FROM {col})"

    def extract_quarter(self, col: str) -> str:
        return f"EXTRACT(QUARTER FROM {col})"

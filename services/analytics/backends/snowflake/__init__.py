"""Snowflake database backend."""

from __future__ import annotations

import contextlib
import re
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    finite,
    infer_type,
    json_properties,
    percent_params,
    pick_events_table,
    quoted,
    suggest_fields,
    tables_of,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.snowflake.credentials import SnowflakeCredentials

# What the driver calls the types that have another name in SQL.
_SQL_NAMES = {"FIXED": "NUMBER", "REAL": "FLOAT"}


def _private_key(pem: str, passphrase: str | None) -> Any:
    from cryptography.exceptions import UnsupportedAlgorithm
    from cryptography.hazmat.primitives.serialization import load_pem_private_key
    from snowflake.connector.errors import OperationalError

    try:
        secret = passphrase.encode() if passphrase else None
        return load_pem_private_key(pem.encode(), secret)
    except (TypeError, ValueError, UnsupportedAlgorithm):
        raise OperationalError(
            "The private key cannot be read. Paste the whole file, from BEGIN to END, "
            "and give its passphrase if it has one."
        ) from None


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
            "warehouse": creds.warehouse,
            "database": creds.database,
            "schema": creds.schema_,
            "login_timeout": 30,  # the connector would retry for 5 minutes
            # Otherwise a session starts without the warehouse that does not exist.
            "validate_default_parameters": True,
            # An account can have others: the days and the weeks would start elsewhere.
            "timezone": "UTC",
            "session_parameters": {"WEEK_START": 1},
        }
        if creds.private_key:
            passphrase = creds.private_key_passphrase
            kwargs["private_key"] = _private_key(creds.private_key, passphrase)
        else:
            kwargs["password"] = creds.password
        for name in ("role", "host", "port", "protocol"):
            if value := getattr(creds, name):
                kwargs[name] = value
        return snowflake.connector.connect(**kwargs)

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "snowflake")

    def is_connection_error(self, exc: Exception) -> bool:
        from snowflake.connector.errors import DatabaseError, Error, OperationalError

        if isinstance(exc, DatabaseError) and not isinstance(exc, OperationalError):
            # Snowflake has answered: about who asks, the session, or the query.
            state = str(exc.sqlstate)
            return state.startswith(("08", "28")) or 390100 <= exc.errno < 390200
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

    def get_column_types(self, conn: Any, table_expr: str) -> dict[str, str]:
        """The columns of a table or of a query, that Snowflake does not run for it."""
        from snowflake.connector.constants import FIELD_ID_TO_NAME

        cursor = conn.cursor()
        try:
            described = cursor.describe(f"SELECT * FROM {table_expr}")
            kinds = {
                column.name: FIELD_ID_TO_NAME[column.type_code] for column in described
            }
            return {name: _SQL_NAMES.get(kind, kind) for name, kind in kinds.items()}
        except Exception:
            return {}
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def resolve_prop_expr(self, path: str, col_types: dict[str, str]) -> str:
        """The exact name of a column, or a key of the JSON that it holds."""
        name, _, key = path.partition(".")
        column = quoted(name, '"')
        if not key:
            return column
        if col_types.get(name) == "TEXT":
            column = f"TRY_PARSE_JSON({column})"
        return self.json_extract_string(column, key)

    def table_exists(self, conn: Any, table_name: str) -> bool:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT 1 FROM {self.table_expr(table_name)} LIMIT 1")
                return True
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return False

    def get_tables(self, conn: Any) -> list[str]:
        cursor = conn.cursor()
        try:
            # The tables and the views. Without a place, those of the whole database.
            cursor.execute("SHOW OBJECTS IN SCHEMA")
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
            cursor.execute(f'SHOW OBJECTS IN SCHEMA "{schema}"')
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
        # Its reference has no way to read the columns of a foreign key.
        return tables_of(columns, [], here)

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        def types_of(table: str) -> dict[str, str]:
            return self.get_column_types(conn, self.table_expr(table))

        tables = self.get_tables(conn)
        events_table = pick_events_table(tables, events_table_hint) or ""
        if (
            events_table_hint
            and "." in events_table_hint
            and types_of(events_table_hint)
        ):
            events_table = events_table_hint
        # The exact names: queries quote them, and "user_id" is not "USER_ID".
        columns = [
            ColumnInfo(name, kind)
            for name, kind in (types_of(events_table) if events_table else {}).items()
        ]
        suggestions = suggest_fields(columns)
        others = [c for c in columns if c.name not in suggestions.values()]
        # What can hold a JSON: people keep one in a text too.
        names = [c.name for c in others if c.type in ("VARIANT", "OBJECT", "TEXT")]
        said = self._first_values(conn, events_table, names)
        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=[
                prop
                for column in others
                for prop in json_properties(column.name, said.get(column.name, ()))
                or [
                    {
                        "name": column.name.lower(),
                        "path": column.name,
                        "type": infer_type(column.type),
                    }
                ]
            ],
        )

    def _first_values(
        self, conn: Any, table: str, columns: list[str]
    ) -> dict[str, tuple]:
        """What some columns hold in the first rows."""
        if not columns:
            return {}
        names = ", ".join(f'"{column}"' for column in columns)
        query = f"SELECT {names} FROM {self.table_expr(table)} LIMIT 500"
        rows = self.execute(conn, query, None)
        return dict(zip(columns, zip(*rows, strict=True), strict=False))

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

    def nested(self, expr: str | None) -> str:
        return f"{expr or 'NULL'}::variant"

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
        return f"{col}:{quoted(key, '"')}::string"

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
        # WEEK depends on the settings of the account.
        return f"EXTRACT(WEEKISO FROM {col})"

    def extract_quarter(self, col: str) -> str:
        return f"EXTRACT(QUARTER FROM {col})"

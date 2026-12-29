"""Google BigQuery database backend."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    infer_type,
    pick_events_table,
    quoted,
    suggest_fields,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.bigquery.credentials import BigQueryCredentials
from services.analytics.backends.bigquery.period import in_period

# The rows that say what a JSON holds, and how many keys it can have.
SOME_ROWS = 500
MANY_KEYS = 500

# What cannot be cast to a text, and what gives one.
AS_TEXT = {
    **dict.fromkeys(("JSON", "ARRAY", "STRUCT"), "NULLIF(TO_JSON_STRING({}), 'null')"),
    "BYTES": "TO_HEX({})",
    "GEOGRAPHY": "ST_ASTEXT({})",
}
# How the search reads a column. In a union, a DATETIME is not a TIMESTAMP either.
READ_AS = {**AS_TEXT, "DATETIME": "TIMESTAMP({})"}

# Segment and RudderStack: when a row arrived, always after what it tells.
LOADED = ("received_at", "loaded_at")

_DAILY_TABLES = re.compile(r"\(SELECT \* FROM `([^`]+\*)`")


class BigQueryBackend:
    """Each connection is a dataset. ``connection.py`` says what is asked, and how."""

    # ``12 = '12'`` is an error, and a date is not always a timestamp.
    types_are_strict = True
    # Whatever the number of rows that it gives: a LIMIT changes nothing.
    reads_are_paid = True

    @property
    def dialect_name(self) -> str:
        return "bigquery"

    @property
    def identifier_quote_char(self) -> str:
        return "`"

    @property
    def use_pool(self) -> bool:
        return True

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> BigQueryCredentials:
        return BigQueryCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = BigQueryCredentials.model_validate(credentials.model_dump())
        return f"bigquery://{creds.project}/{creds.dataset}"

    def open(self, credentials: BaseModel, read_only: bool = True) -> Any:
        from services.analytics.backends.bigquery.connection import Connection

        creds = BigQueryCredentials.model_validate(credentials.model_dump())
        return Connection(creds, read_only)

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "bigquery")

    def is_connection_error(self, exc: Exception) -> bool:
        return isinstance(exc, ConnectionError)

    def say_hello(self, conn: Any) -> None:
        """Whether we may ask a question. Nothing runs: it is free."""
        conn.plan("SELECT 1")

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        return frozenset(self.get_column_types(conn, table_expr))

    def get_column_types(self, conn: Any, source: str) -> dict[str, str]:
        """By column, and by field of a record. It is free, for a query too."""
        from services.analytics.backends.bigquery.connection import columns_of

        try:
            if daily := _DAILY_TABLES.match(source):
                fields = conn.describe(daily[1]).schema
            elif source.startswith("("):
                fields = conn.plan(f"SELECT * FROM {source}")
            else:
                fields = conn.describe(source.replace("`", "")).schema
        except Exception:
            return {}
        return columns_of(fields)

    def resolve_prop_expr(self, path: str, col_types: dict[str, str]) -> str:
        """A column, a field of a record, or a key of a column that holds JSON."""
        known = [name for name in col_types if f"{path}.".startswith(f"{name}.")]
        column = max(known, key=len, default=path.partition(".")[0])
        value = quoted(column, "`")
        if key := path[len(column) + 1 :]:
            return self.json_extract_string(value, key)
        return AS_TEXT.get(col_types.get(column, ""), "{}").format(value)

    def table_exists(self, conn: Any, table_name: str) -> bool:
        try:
            conn.describe(table_name)
            return True
        except Exception:
            return False

    def get_tables(self, conn: Any) -> list[str]:
        return list(conn.tables())

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        try:
            return [column.name for column in _columns(conn.describe(table))]
        except Exception:
            return []

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        """The dataset of the connection. A project can have hundreds of them."""
        place = conn.dataset.dataset_id
        if conn.dataset.project != conn.project:
            place = f"{conn.dataset.project}.{place}"
        if schema is None:
            return [{"name": place, "full_name": place, "kind": "schema"}]
        return [
            {"name": name, "full_name": f"{schema}.{name}", "kind": "table"}
            for name in conn.tables()
        ]

    def read_tables(self, conn: Any) -> list[TableInfo]:
        tables = conn.tables()
        with ThreadPoolExecutor() as threads:
            described = threads.map(conn.get, tables.values())
            return [
                TableInfo(
                    name,
                    [
                        ColumnInfo(column, kind, READ_AS.get(kind, "{}"))
                        for column, kind in _types(table).items()
                        if "." not in column
                    ],
                    _links(table),
                    _of_period(name, table),
                )
                for name, table in zip(tables, described, strict=True)
            ]

    def first_rows(
        self, conn: Any, table: str, limit: int
    ) -> dict[str, list[str]] | None:
        """What the first rows have in each column, as texts. It is free.

        A view has no rows to give, and what is in a JSON is for ``detect_schema``.
        """
        described = conn.describe(table)
        if described.table_type != "TABLE":
            return None
        types = {
            name: kind for name, kind in _types(described).items() if "." not in name
        }
        read = [name for name, kind in types.items() if kind not in AS_TEXT]
        rows = conn.first_rows(described, read, limit)
        return {
            name: [_text(row[name]) for row in rows if row.get(name) is not None]
            for name in types
        }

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
        table = conn.describe(events_table)
        columns = _columns(table)
        suggestions = suggest_fields(columns)
        can_be_json = [one.name for one in columns if one.type in ("JSON", "STRING")]
        rows = conn.first_rows(table, can_be_json, SOME_ROWS)
        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=[
                prop
                for column in columns
                if column.name not in suggestions.values() and column.type != "ARRAY"
                for prop in _properties(column, [row.get(column.name) for row in rows])
            ],
        )

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        return conn.answer(query, params)

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        if not params and query.endswith(" LIMIT 0"):
            # Only the names are wanted. The query would be billed as if it had no limit.
            return [column.name for column in conn.plan(query)], []
        return conn.ask(query, params)

    def table_expr(self, name: str) -> str:
        name = name.replace("`", "")
        if not name.endswith("*"):
            return f"`{name}`"
        # A table for each day: only the days of the period are read.
        first, last = (
            f"FORMAT_DATE('%Y%m%d', @{day}_day)" for day in ("first", "last")
        )
        days = f"_TABLE_SUFFIX BETWEEN {first} AND {last}"
        return f"(SELECT * FROM `{name}` WHERE {days})"

    def build_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        """Casting a column to the type that it has changes nothing for BigQuery."""
        core = {
            "user_id": (uid_field, "STRING"),
            "timestamp": (ts_field, "TIMESTAMP"),
            "event_name": (en_field, "STRING"),
        }
        columns = [
            f"CAST({quoted(column, '`')} AS {kind}) AS {name}"
            for name, (column, kind) in core.items()
        ]
        others = {prop["path"].split(".")[0] for prop in custom_props if "path" in prop}
        columns += [quoted(name, "`") for name in sorted(others - core.keys())]
        period = in_period(quoted(ts_field, "`"))
        return f"(SELECT {', '.join(columns)} FROM {source} WHERE {period})"

    def prepend_events_cte(self, cte_body: str, query: str) -> str:
        start = re.match(r"\s*(with(\s+recursive)?\s+)?", query, re.IGNORECASE)
        rest = query[start.end() :].rstrip() if start else query
        if start and start[1]:
            return f"{start[1]}events AS {cte_body}, {rest}"
        return f"WITH events AS {cte_body} {rest}"

    def step(self, name: str, sql: str) -> str:
        return f"{name} AS ({sql})"

    def date_trunc(self, unit: str, col: str) -> str:
        if unit == "hour":
            return f"TIMESTAMP_TRUNC({col}, HOUR)"
        part = "WEEK(MONDAY)" if unit == "week" else unit.upper()
        return f"DATE_TRUNC({col}, {part})"

    def add_days(self, day: str, days: str) -> str:
        return f"DATE_ADD({day}, INTERVAL {days} DAY)"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        return definition, ""

    def lead(self, column: str, rows: int, window: str) -> str:
        return f"LEAD({column}, {rows}) OVER ({window})"

    def highest_first(self, expr: str) -> str:
        return f"{expr} DESC NULLS LAST"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"DATE_DIFF({_day(end)}, {_day(start)}, DAY)"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"(TIMESTAMP_DIFF({end}, {start}, MICROSECOND) / 1e6)"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        micros = minutes * 60 * 1_000_000
        return f"TIMESTAMP_DIFF({later}, {earlier}, MICROSECOND) > {micros}"

    def string_concat(self, *parts: str) -> str:
        return " || ".join(parts)

    def text(self, value: str) -> str:
        # Between simple quotes, a text cannot go to the next line.
        return text_with_escapes(value).replace("\n", "\\n").replace("\r", "\\r")

    def cast_to_text(self, expr: str) -> str:
        return f"CAST({expr} AS STRING)"

    def nested(self, expr: str | None) -> str:
        # The search already reads a record as a JSON text.
        return self.cast_to_text(expr or "NULL")

    def as_timestamp(self, expr: str) -> str:
        return f"SAFE.TIMESTAMP({expr})"

    def from_epoch(self, seconds: str) -> str:
        return f"TIMESTAMP_MICROS(CAST({seconds} * 1000000 AS INT64))"

    def contains(self, expr: str) -> str:
        return f"STRPOS(LOWER({self.cast_to_text(expr)}), LOWER(?)) > 0"

    def to_number(self, expr: str) -> str:
        number = f"SAFE_CAST(NULLIF({self.cast_to_text(expr)}, '') AS FLOAT64)"
        # The largest one: neither infinite, nor NaN.
        return f"CASE WHEN ABS({number}) <= 1.7976931348623157e308 THEN {number} END"

    def json_extract_string(self, col: str, key: str) -> str:
        path = "".join(f'."{part}"' for part in key.split("."))
        return f"SAFE.JSON_VALUE({col}, {self.text(f'${path}')})"

    def extract_hour(self, col: str) -> str:
        return f"EXTRACT(HOUR FROM {col})"

    def extract_day_of_week(self, col: str) -> str:
        # From 1 for Sunday to 7 for Saturday.
        return f"(EXTRACT(DAYOFWEEK FROM {col}) - 1)"

    def extract_year(self, col: str) -> str:
        return f"EXTRACT(YEAR FROM {col})"

    def extract_month(self, col: str) -> str:
        return f"EXTRACT(MONTH FROM {col})"

    def extract_week(self, col: str) -> str:
        return f"EXTRACT(ISOWEEK FROM {col})"

    def extract_quarter(self, col: str) -> str:
        return f"EXTRACT(QUARTER FROM {col})"


def _day(moment: str) -> str:
    return f"CAST({moment} AS DATE)"


def _types(table: Any) -> dict[str, str]:
    from services.analytics.backends.bigquery.connection import columns_of

    return columns_of(table.schema)


def _columns(table: Any) -> list[ColumnInfo]:
    """Its columns. A record is not one of them: its fields are, ``geo.country``."""
    return [
        ColumnInfo(name, kind)
        for name, kind in _types(table).items()
        if kind != "STRUCT"
    ]


def _links(table: Any) -> dict[str, tuple[str, str]]:
    """BigQuery does not check the foreign keys, but it can keep them."""
    constraints = table.table_constraints
    return {
        columns[0].referencing_column: (
            key.referenced_table.table_id,
            columns[0].referenced_column,
        )
        for key in (constraints.foreign_keys or [] if constraints else [])
        if len(columns := key.column_references) == 1
        and key.referenced_table.dataset_id == table.dataset_id
    }


def _of_period(name: str, table: Any) -> str:
    """The rows loaded since the first day, when the table is cut by their loading."""
    days = table.time_partitioning
    if days and days.field in LOADED:
        loaded = quoted(days.field, "`")
    elif days and not days.field and days.type_ in ("HOUR", "DAY"):
        loaded = "_PARTITIONTIME"
    else:
        return ""
    # The rows that were just sent have no day yet.
    return f"(SELECT * FROM `{name}` WHERE {loaded} >= @first_day OR {loaded} IS NULL)"


def _text(value: object) -> str:
    """As BigQuery writes it: ``true``, and not ``True``."""
    return str(value).lower() if isinstance(value, bool) else str(value)


def _properties(column: ColumnInfo, values: list) -> Iterator[dict]:
    """The column, or each key of the objects that it holds."""
    objects = [said for said in map(_object, values) if isinstance(said, dict)]
    kinds: dict[str, bool] = {}
    for said in objects:
        for key, value in _keys(said):
            is_number = type(value) in (int, float)
            kinds[key] = kinds.get(key, True) and is_number
    if not kinds:
        yield {
            "name": column.name,
            "path": column.name,
            "type": infer_type(column.type),
        }
    for key in sorted(kinds)[:MANY_KEYS]:
        yield {
            "name": key,
            "path": f"{column.name}.{key}",
            "type": "number" if kinds[key] else "string",
        }


def _keys(said: dict) -> Iterator[tuple[str, object]]:
    for key, value in said.items():
        if isinstance(value, dict):
            yield from ((f"{key}.{name}", inside) for name, inside in value.items())
        elif value is not None:
            yield key, value


def _object(value: object) -> object:
    if isinstance(value, str) and value.startswith("{"):
        try:
            return json.loads(value)
        except ValueError:
            return value
    return value

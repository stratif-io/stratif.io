"""MySQL and MariaDB: one backend, and SQL that both of them read."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from itertools import cycle
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    infer_type,
    percent_params,
    pick_events_table,
    quoted,
    sample_property_types,
    suggest_fields,
    tables_of,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.mysql.credentials import MySQLCredentials

if TYPE_CHECKING:
    from services.analytics.backends.mysql.connection import SharedConnection

# How long to wait for a server that does not answer.
CONNECT_SECONDS = 10
# No page waits longer than this: then the server stops the query.
QUERY_SECONDS = 600
# A connection answers one query at a time, and a page asks about ten of them.
CONNECTIONS = 4

# Of the server itself, not of the people who use it.
_SYSTEM = "('mysql', 'sys', 'information_schema', 'performance_schema')"
_NUMBER = r"^ *[-+]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][-+]?[0-9]{1,2})? *$"


class MySQLBackend:
    def __init__(self) -> None:
        self._turn = cycle(range(CONNECTIONS))

    @property
    def dialect_name(self) -> str:
        return "mysql"

    @property
    def identifier_quote_char(self) -> str:
        return "`"

    @property
    def use_pool(self) -> bool:
        return True

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> MySQLCredentials:
        return MySQLCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = MySQLCredentials.model_validate(credentials.model_dump())
        return f"mysql://{creds.user}:****@{creds.host}:{creds.port}/{creds.database}"

    def open(self, credentials: BaseModel, read_only: bool = True) -> SharedConnection:
        from services.analytics.backends.mysql.connection import SharedConnection

        creds = MySQLCredentials.model_validate(credentials.model_dump())
        conn = SharedConnection(**creds.model_dump(), connect_timeout=CONNECT_SECONDS)
        conn.prepare(
            read_only=read_only, query_seconds=QUERY_SECONDS, grace=CONNECT_SECONDS
        )
        return conn

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "mysql", next(self._turn))

    def is_connection_error(self, exc: Exception) -> bool:
        from pymysql.err import InterfaceError

        return isinstance(exc, InterfaceError)

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        return frozenset(self.get_column_types(conn, table_expr))

    def get_column_types(self, conn: Any, table_expr: str) -> dict[str, str]:
        """What the columns of a table or of a query hold, without reading a row."""
        try:
            return conn.kinds(f"SELECT * FROM {table_expr} LIMIT 0")
        except Exception:
            return {}

    def table_exists(self, conn: Any, table_name: str) -> bool:
        return bool(self.get_column_types(conn, self.table_expr(table_name)))

    def get_tables(self, conn: Any) -> list[str]:
        return [row[0] for row in self.execute(conn, "SHOW TABLES", None)]

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        return list(self.get_column_types(conn, self.table_expr(table)))

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        if schema is None:
            rows = self.execute(
                conn,
                "SELECT schema_name FROM information_schema.schemata "
                f"WHERE schema_name NOT IN {_SYSTEM} ORDER BY 1",
                None,
            )
            return [{"name": r[0], "full_name": r[0], "kind": "schema"} for r in rows]
        rows = self.execute(
            conn,
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = ? ORDER BY 1",
            [schema],
        )
        return [
            {"name": r[0], "full_name": f"{schema}.{r[0]}", "kind": "table"}
            for r in rows
        ]

    def read_tables(self, conn: Any) -> list[TableInfo]:
        """Those of the database that the connection names.

        A server often has several applications, and MariaDB opens each table to read it.
        """
        # Two texts with different collations cannot be compared: two types, then.
        columns = self.execute(
            conn,
            f"""
            SELECT '', table_name, column_name,
                CONCAT_WS(' ', {_TYPE}, collation_name), data_type, ordinal_position
            FROM information_schema.columns
            WHERE table_schema = DATABASE() AND NOT {_IS_SHAPE}
            UNION ALL
            SELECT '', table_name, NULL, NULL, NULL, 0
            FROM information_schema.tables WHERE table_schema = DATABASE()
            ORDER BY 2, 6
            """,
            None,
        )
        links = self.execute(
            conn,
            "SELECT '', table_name, MIN(column_name), '', MIN(referenced_table_name), "
            "MIN(referenced_column_name) FROM information_schema.key_column_usage "
            "WHERE table_schema = DATABASE() AND referenced_table_schema = DATABASE() "
            "GROUP BY table_name, constraint_name HAVING COUNT(*) = 1",
            None,
        )
        rows = [(*row[:4], _READ_AS.get(row[4], "{}")) for row in columns]
        return tables_of(rows, links, here="")

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        tables = self.get_tables(conn)
        table = pick_events_table(tables, events_table_hint)
        if not table:
            return SchemaInfo(tables, "", [], {}, [])
        columns = [
            ColumnInfo(name, sql_type)
            for name, sql_type in self.execute(
                conn,
                f"SELECT column_name, {_TYPE} FROM information_schema.columns "
                f"WHERE table_schema = DATABASE() AND table_name = ? "
                f"AND NOT {_IS_SHAPE} ORDER BY ordinal_position",
                [table],
            )
        ]
        suggestions = suggest_fields(columns)
        proposed = []
        for column in columns:
            if column.name not in suggestions.values():
                proposed += self._properties(conn, table, column)
        return SchemaInfo(tables, table, columns, suggestions, proposed)

    def _properties(self, conn: Any, table: str, column: ColumnInfo) -> list[dict]:
        """A column, or what it holds when it is JSON: ``properties.plan``."""
        kind = infer_type(column.type)
        keys = list(self._keys(conn, table, column.name)) if kind == "string" else []
        if not keys:
            return [{"name": column.name, "path": column.name, "type": kind}]
        holder = self._name(column.name)
        numbers = sample_property_types(
            lambda sql: self.execute(
                conn, sql.replace(f'"{table}"', f"`{table}`"), None
            ),
            table,
            {key: self.json_extract_string(holder, key) for key in keys},
            self.to_number,
        )
        return [
            {
                "name": key,
                "path": f"{column.name}.{key}",
                "type": numbers.get(key, "string"),
            }
            for key in keys
        ]

    def _keys(self, conn: Any, table: str, column: str) -> Iterator[str]:
        """The keys of a column of JSON objects, ``page.url`` when one holds another."""
        name, rows = self._name(column), f"FROM {self._name(table)}"
        first = self.execute(
            conn, f"SELECT {name} {rows} WHERE {name} <> '' LIMIT 1", None
        )
        if not (first and str(first[0][0]).lstrip().startswith("{")):
            return
        rows += f" WHERE JSON_VALID({name})"
        sets = f"SELECT DISTINCT JSON_KEYS({name}) {rows} LIMIT 2000"
        keys = {
            key: {}
            for (found,) in self.execute(conn, sets, None)
            for key in json.loads(found or "[]")
        }
        # One pass over the whole table is enough: the first rows say the rest.
        for (text,) in self.execute(conn, f"SELECT {name} {rows} LIMIT 1000", None):
            row = json.loads(text)
            for key, value in row.items() if isinstance(row, dict) else ():
                if isinstance(value, dict):
                    keys[key] |= value
        for key, inside in keys.items():
            yield from (f"{key}.{one}" for one in inside) if inside else (key,)

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        return self.execute_with_columns(conn, query, params)[1]

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        # Without a value to write, a % is only a sign.
        return conn.ask(percent_params(query), params) if params else conn.ask(query)

    def _name(self, column: str) -> str:
        return f"`{column.replace('`', '``')}`"

    def table_expr(self, name: str) -> str:
        return quoted(name, "`")

    def build_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        return self.build_typed_events_cte(
            source, uid_field, ts_field, en_field, custom_props, {}
        )

    def build_typed_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
        col_types: dict[str, str],
    ) -> str:
        """The events, with texts that are compared letter by letter.

        A number stays one, and so does a date: the server keeps its indexes on them.
        """
        paths = [prop["path"].partition(".") for prop in custom_props if "path" in prop]
        inside = {column for column, dot, _ in paths if dot}
        # Before anything is chosen, every column can be asked.
        chosen = {column for column, _, _ in paths} or set(col_types)
        user, name = self._name(uid_field), self._name(en_field)
        columns = [
            f"{_as_read(user, col_types.get(uid_field, 'text'))} AS user_id",
            f"{self._name(ts_field)} AS timestamp",
            f"{self.cast_to_text(_as_read(name, col_types.get(en_field, 'text')))}"
            " AS event_name",
        ]
        for column in sorted(chosen):
            if column.lower() not in ("user_id", "timestamp", "event_name"):
                kind, written = col_types.get(column, ""), self._name(column)
                if kind == "text" and column in inside:
                    kind = "json"
                columns.append(f"{_as_read(written, kind)} AS {written}")
        # Many programs write a date full of zeros for "never".
        happened = f"NOT ({self._name(ts_field)} <=> 0)"
        return f"(SELECT {', '.join(columns)} FROM {source} WHERE {happened})"

    def resolve_prop_expr(self, path: str, col_types: dict[str, str]) -> str:
        column, _, key = path.partition(".")
        name = self._name(column)
        if not key:
            return name
        if col_types.get(column) == "json":
            return _inside(name, key)
        return self.json_extract_string(name, key)

    def prepend_events_cte(self, cte_body: str, query: str) -> str:
        q = query.strip()
        if re.match(r"(show|desc|describe)\s", q, re.IGNORECASE):
            return q
        cte_def = f"events AS {cte_body}"
        m = re.match(r"(with\s+)", q, re.IGNORECASE)
        if m:
            return q[: m.end()] + cte_def + ", " + q[m.end() :]
        return f"WITH {cte_def} {q}"

    def date_trunc(self, unit: str, col: str) -> str:
        day, new_year = f"DATE({col})", f"MAKEDATE(YEAR({col}), 1)"
        return {
            "hour": f"(TIMESTAMP({day}) + INTERVAL HOUR({col}) HOUR)",
            "day": day,
            "week": f"({day} - INTERVAL WEEKDAY({col}) DAY)",
            "month": f"({day} - INTERVAL DAYOFMONTH({col}) - 1 DAY)",
            "quarter": f"({new_year} + INTERVAL QUARTER({col}) - 1 QUARTER)",
            "year": new_year,
        }[unit]

    def add_days(self, day: str, days: str) -> str:
        return f"(DATE({day}) + INTERVAL {days} DAY)"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        # MySQL sorts out a window again each time that it is written. A name is once.
        return name, f"WINDOW {name} AS ({definition})"

    def lead(self, column: str, rows: int, window: str) -> str:
        over = window if window.isidentifier() else f"({window})"
        return f"LEAD({column}, {rows}) OVER {over}"

    def highest_first(self, expr: str) -> str:
        return f"{expr} DESC"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"DATEDIFF({end}, {start})"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"(TIMESTAMPDIFF(MICROSECOND, {start}, {end}) / 1e6)"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        return f"{later} > {earlier} + INTERVAL {minutes} MINUTE"

    def string_concat(self, *parts: str) -> str:
        return f"CONCAT({', '.join(parts)})"

    def text(self, value: str) -> str:
        return text_with_escapes(value)

    def cast_to_text(self, expr: str) -> str:
        return f"CAST({expr} AS CHAR)"

    def as_timestamp(self, expr: str) -> str:
        return f"CAST({expr} AS DATETIME(6))"

    def from_epoch(self, seconds: str) -> str:
        # FROM_UNIXTIME stops in 2038 on some servers.
        return f"(TIMESTAMP('1970-01-01') + INTERVAL ({seconds}) SECOND)"

    def contains(self, expr: str) -> str:
        return f"LOCATE(LOWER(?), LOWER({self.cast_to_text(expr)})) > 0"

    def to_number(self, expr: str) -> str:
        # Alone, "12abc" is 12 and "abc" is 0.
        text = self.cast_to_text(expr)
        return f"CASE WHEN {text} REGEXP '{_NUMBER}' THEN {text} + 0e0 END"

    def json_extract_string(self, col: str, key: str) -> str:
        # MySQL stops at the first row that is not JSON.
        return _inside(f"IF(JSON_VALID({col}), {col}, NULL)", key)

    def extract_hour(self, col: str) -> str:
        return f"HOUR({col})"

    def extract_day_of_week(self, col: str) -> str:
        return f"(DAYOFWEEK({col}) - 1)"

    def extract_year(self, col: str) -> str:
        return f"YEAR({col})"

    def extract_month(self, col: str) -> str:
        return f"MONTH({col})"

    def extract_week(self, col: str) -> str:
        return f"WEEK({col}, 3)"

    def extract_quarter(self, col: str) -> str:
        return f"QUARTER({col})"


# ── What the server says ─────────────────────────────────────────────────────

# Programs keep yes and no in one of these.
_TYPE = (
    "IF(column_type LIKE 'tinyint(1)%' OR column_type = 'bit(1)', 'boolean', data_type)"
)
# Maps: neither a text nor a number.
_IS_SHAPE = (
    "data_type IN ('geometry', 'point', 'linestring', 'polygon', 'multipoint', "
    "'multilinestring', 'multipolygon', 'geomcollection', 'geometrycollection')"
)


def _as_read(name: str, kind: str) -> str:
    if kind == "bits":
        return f"({name} + 0)"
    if kind == "bytes":
        return f"IF(CAST({name} AS CHAR) = {name}, CAST({name} AS CHAR), HEX({name}))"
    return f"CAST({name} AS CHAR)" if kind == "text" else name


_READ_AS = {
    "bit": _as_read("{0}", "bits"),
    # Not a text: the 16 bytes of an identifier.
    "binary": "HEX({0})",
    **dict.fromkeys(
        ("varbinary", "tinyblob", "blob", "mediumblob", "longblob"),
        _as_read("{0}", "bytes"),
    ),
}


def _inside(holder: str, key: str) -> str:
    """SQL text of what is at ``page.url`` in a JSON value."""
    parts = [part.replace("\\", "\\\\").replace('"', '\\"') for part in key.split(".")]
    path = text_with_escapes("$" + "".join(f'."{part}"' for part in parts))
    found = f"CAST(JSON_EXTRACT({holder}, {path}) AS CHAR)"
    # The null of JSON is no value, and "null" is a text.
    return f"CAST(JSON_UNQUOTE(NULLIF({found}, 'null')) AS CHAR)"

"""Shared helpers for backend schema detection."""

from __future__ import annotations

import contextlib
import itertools
import json
import re
from collections.abc import Callable, Iterable, Sequence
from typing import Any

from services.analytics.backends.base import ColumnInfo, TableInfo

# Permissive identifier pattern: letters, digits, underscore, dash, dot.
# Dot allowed so callers can pass "schema.table" where relevant, and a last star
# for the daily tables of BigQuery: "events_*".
# Rejects quotes, semicolons, backticks, whitespace — anything that could
# break out of an f-string-interpolated SQL identifier.
_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.\-]{0,127}\*?$")


def validate_identifier(name: str | None, *, label: str = "identifier") -> None:
    """Raise ValueError if name is not a safe SQL identifier.

    Catalog/schema/table names from API input are f-string interpolated into
    SQL by several warehouse backends. Reject anything that could break out.
    """
    if name is None:
        return
    if not _IDENT_RE.match(name):
        raise ValueError(f"Invalid {label}: {name!r}")


def quoted(name: str, mark: str) -> str:
    """``sales.orders`` between the quotes of an engine, part by part."""
    return ".".join(f"{mark}{part}{mark}" for part in name.split("."))


def host_of(address: str) -> str:
    """``https://example.com/home``, as a browser shows it, is ``example.com``."""
    return re.sub(r"^\w+://|[/?].*$", "", address.strip())


def tables_of(
    columns: Iterable[Sequence], links: Iterable[Sequence], here: str
) -> list[TableInfo]:
    """The tables, from rows of schema, table, column and type.

    A row can end with the way to read its column. Without a column, it is a table that
    has none, such as a view on a table that is gone. A link is a schema, a table and a
    column, then those it points to. The tables of ``here``, the schema in use, need no
    other name than theirs.
    """

    def name(schema: str, table: str) -> str:
        return table if schema == here else f"{schema}.{table}"

    tables: dict[str, TableInfo] = {}
    for schema, table, column, sql_type, *read_as in columns:
        # A dot separates the schema: no way to name a table that has one.
        if "." not in schema and "." not in table:
            found = tables.setdefault(
                name(schema, table), TableInfo(name(schema, table))
            )
            if column:
                found.columns.append(ColumnInfo(column, sql_type, *read_as))
    for schema, table, column, other_schema, other_table, key in links:
        if found := tables.get(name(schema, table)):
            found.links[column] = (name(other_schema, other_table), key)
    return list(tables.values())


def text_with_escapes(value: str) -> str:
    """For the engines where ``\\`` means something between quotes."""
    return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"


def text_as_it_is(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


# Comments, names and texts: a sign between them is only a sign.
_ASIDE = r"""--[^\n]*|/\*.*?\*/|"[^"]*"|`[^`]*`"""
_PARAMS = re.compile(rf"{_ASIDE}|'(?:[^']|'')*'|\?", re.DOTALL)
# Some of these engines have one more kind of comment. PostgreSQL has ``#>>`` instead.
_PARAMS_WITH_ESCAPES = re.compile(
    rf"#[^\n]*|{_ASIDE}|'(?:[^'\\]|\\.|'')*'|\?", re.DOTALL
)


def write_params(
    query: str, written: Callable[[int], str], *, escapes: bool = True
) -> str:
    """The query, with each ``?`` written the way a driver wants it.

    ``escapes``: in the texts of this engine, ``\\'`` is a quote and not the end.
    """
    pattern = _PARAMS_WITH_ESCAPES if escapes else _PARAMS
    numbers = itertools.count()
    return pattern.sub(
        lambda found: written(next(numbers)) if found[0] == "?" else found[0], query
    )


def percent_params(query: str, *, escapes: bool = True) -> str:
    """For the drivers that want ``%s``, and that read any other ``%`` too."""
    return write_params(query.replace("%", "%%"), lambda _: "%s", escapes=escapes)


def _to_named_params(query: str, params: list[Any]) -> tuple[str, dict[str, Any]]:
    """Convert positional ? params to named :p0, :p1, ... params."""
    named: dict[str, Any] = {}

    def name(i: int) -> str:
        named[f"p{i}"] = params[i] if i < len(params) else None
        return f":p{i}"

    return write_params(query, name), named


_KNOWN_USER_ID = ("user_id", "userid", "user", "account_id", "customer_id", "uid")
_KNOWN_TIMESTAMP = (
    "timestamp",
    "ts",
    "created_at",
    "event_time",
    "time",
    "datetime",
    "date",
)
_KNOWN_EVENT_NAME = ("event_name", "event", "action", "event_type", "name", "type")


def pick_events_table(tables: list[str], hint: str | None) -> str | None:
    if hint:
        if hint in tables:
            return hint
        # Frontend sends schema-qualified names ("main.evenement") but most
        # backends list bare table names. Match on the last dotted segment.
        last = hint.rsplit(".", 1)[-1]
        if last in tables:
            return last
        # Someone who types "events" means the EVENTS that Snowflake stores.
        for table in tables:
            if table.lower() == last.lower():
                return table
    return next(
        (t for t in tables if t.lower() in ("events", "event", "analytics")),
        tables[0] if tables else None,
    )


def suggest_fields(columns: list[ColumnInfo]) -> dict:
    col_lower = {c.name.lower(): c.name for c in columns}
    suggestions: dict = {}
    for candidate in _KNOWN_USER_ID:
        if candidate in col_lower:
            suggestions["user_id_field"] = col_lower[candidate]
            break
    for candidate in _KNOWN_TIMESTAMP:
        if candidate in col_lower:
            suggestions["timestamp_field"] = col_lower[candidate]
            break
    for candidate in _KNOWN_EVENT_NAME:
        if candidate in col_lower:
            suggestions["event_name_field"] = col_lower[candidate]
            break
    return suggestions


def infer_type(sql_type: str) -> str:
    t = sql_type.upper()
    if any(
        x in t
        for x in (
            "INT",
            "FLOAT",
            "DOUBLE",
            "DECIMAL",
            "NUMERIC",
            "NUMBER",
            "REAL",
            "HUGEINT",
            "BIGINT",
            "SMALLINT",
            "TINYINT",
        )
    ):
        return "number"
    if "BOOL" in t:
        return "boolean"
    if any(x in t for x in ("TIMESTAMP", "DATE", "TIME")):
        return "timestamp"
    return "string"


def json_properties(column: str, values: Iterable[Any]) -> list[dict]:
    """The keys of some JSON texts, and those of the objects inside, as properties.

    A key is a number when it is never anything else. Without a JSON, there is none.
    """
    are_numbers: dict[str, bool] = {}

    def read(said: dict, parent: str = "") -> None:
        for key, value in said.items():
            if not key or "." in key or value is None:
                continue  # a dot in a path is a step
            if isinstance(value, dict) and value and not parent:
                read(value, f"{key}.")
            else:
                name = parent + key
                is_number = type(value) in (int, float)
                are_numbers[name] = are_numbers.get(name, True) and is_number

    for value in values:
        with contextlib.suppress(ValueError, TypeError):
            if isinstance(said := json.loads(value), dict):
                read(said)
    return [
        {
            "name": name,
            "path": f"{column}.{name}",
            "type": "number" if is_number else "string",
        }
        for name, is_number in sorted(are_numbers.items())
    ]


def finite(number: str) -> str:
    """SQL: this number, or NULL when it is infinite or NaN."""
    return f"CASE WHEN ABS({number}) < CAST('inf' AS DOUBLE) THEN {number} END"


def sample_property_types(
    execute_fn,
    table: str,
    prop_exprs: dict[str, str],
    to_number: Callable[[str], str],
) -> dict[str, str]:
    """Sample up to 500 rows to detect numeric JSON properties.

    Args:
        execute_fn: callable(sql: str) -> list[row] | None
        table: events table name
        prop_exprs: {property_name: sql_expression} for string-typed props
        to_number: the one of the backend
    Returns:
        dict mapping name -> "number" for each upgraded property (empty = no upgrades)
    """
    if not prop_exprs:
        return {}
    try:
        names = list(prop_exprs.keys())
        cast_cols = ", ".join(
            f"MAX({to_number(prop_exprs[name])}) AS col_{i}"
            for i, name in enumerate(names)
        )
        sql = (
            f'SELECT {cast_cols} FROM (SELECT * FROM "{table}" LIMIT 500) AS first_rows'
        )
        rows = execute_fn(sql)
        if not rows:
            return {}
        row = rows[0]
        return {names[i]: "number" for i, val in enumerate(row) if val is not None}
    except Exception:
        return {}

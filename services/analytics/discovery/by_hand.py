"""A query that somebody wrote: which columns it gives, and what they hold."""

import json
import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import replace
from datetime import date
from decimal import Decimal

from services.analytics.backends.base import DatabaseBackend
from services.analytics.discovery.found import CORE, Found, Property, name_for

SOME_ROWS = 2000  # as many as a search reads: few events may have a key


class WrongColumns(ValueError):
    """The message is for the person who wrote the query."""


def read(backend: DatabaseBackend, conn, query: str) -> Found:
    query = query.strip().rstrip(";").rstrip()
    columns, rows = backend.execute_with_columns(
        # On its own lines: the last one of a query can be a comment.
        conn,
        f"SELECT * FROM (\n{query}\n) AS source LIMIT {SOME_ROWS}",
        None,
    )
    named = {column.lower(): column for column in columns}
    if missing := [name for name in CORE if name not in named]:
        raise WrongColumns(
            "The query must give user_id, timestamp and event_name. "
            f"There is no {' and no '.join(missing)}."
        )
    if twice := [name for name, count in Counter(columns).items() if count > 1]:
        raise WrongColumns(
            f"The query gives several columns named {' and '.join(twice)}. "
            "Each one needs a name of its own."
        )
    properties: list[Property] = []
    for position, column in enumerate(columns):
        if column.lower() in CORE or not re.fullmatch(r"[A-Za-z_]\w*", column, re.A):
            continue
        for prop in _properties(column, [row[position] for row in rows]):
            taken = {*CORE, *(one.name for one in properties)}
            name = name_for(prop.name, taken, owner=column.lower())
            properties.append(replace(prop, name=name))
    return Found(
        query=query,
        core=(named["user_id"], named["timestamp"], named["event_name"]),
        properties=properties,
    )


def _properties(column: str, values: list) -> Iterator[Property]:
    """The column, or each key of the objects that it holds."""
    values = [value for value in values if value is not None]
    objects = [said for said in map(_object, values) if isinstance(said, dict)]
    if not objects or len(objects) < len(values):
        name = column.lower() if column.isupper() else column
        yield Property(name, _kind(values), column)
        return
    keys = dict.fromkeys(key for said in objects for key in said)
    for key in keys:
        if re.fullmatch(r"[\w\-]+", key, re.A):
            said = [one[key] for one in objects if one.get(key) is not None]
            yield Property(key, _kind(said), f"{column}.{key}")


def _object(value: object) -> object:
    if isinstance(value, str) and value.startswith("{"):
        try:
            return json.loads(value)
        except ValueError:
            return value
    return value


def _kind(values: list) -> str:
    kinds = {
        "boolean": bool,
        "number": (int, float, Decimal),
        "timestamp": date,
    }
    for kind, types in kinds.items():
        if values and all(isinstance(value, types) for value in values):
            return kind
    return "string"

"""DatabaseBackend Protocol and shared data types."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict

# Where a property is: ``properties.plan``. It is written inside the SQL.
PATH = re.compile(r"^[a-zA-Z_][a-zA-Z0-9_.$\-']*$")


class Credentials(BaseModel):
    """What opens a database. Its errors reach the log: without the values."""

    model_config = ConfigDict(hide_input_in_errors=True)


class TooMuchToRead(Exception):
    """A limit stopped a query before it cost anything. The message is for people."""


@dataclass
class ColumnInfo:
    """One column returned by detect_schema()."""

    name: str
    type: str  # raw SQL type string, e.g. "VARCHAR", "BIGINT"
    # What the search writes to read it, where its name alone gives bytes: "HEX({})".
    read_as: str = "{}"


@dataclass
class TableInfo:
    """A table that can be read, named as ``table_expr`` wants it."""

    name: str
    columns: list[ColumnInfo] = field(default_factory=list)
    # {"customer_id": ("customers", "id")}, on the engines that keep them.
    links: dict[str, tuple[str, str]] = field(default_factory=dict)
    # For a log that nobody changes: how to read only what can be in the period, on the
    # engines where the rest costs money.
    of_period: str = ""


@dataclass
class SchemaInfo:
    """Full schema detection result — mirrors the existing API response shape."""

    tables: list[str]
    events_table: str
    columns: list[ColumnInfo]
    suggestions: dict
    proposed_custom_properties: list[dict]

    def __post_init__(self) -> None:
        """Leaves out ``first name``: it cannot be saved, and would stop the others."""
        self.proposed_custom_properties = [
            prop for prop in self.proposed_custom_properties if PATH.match(prop["path"])
        ]


@runtime_checkable
class DatabaseBackend(Protocol):
    """Interface that every database backend must implement."""

    @property
    def dialect_name(self) -> str: ...

    @property
    def identifier_quote_char(self) -> str: ...

    @property
    def use_pool(self) -> bool: ...

    @property
    def dates_are_texts(self) -> bool: ...

    def parse_credentials(self, raw: dict) -> BaseModel: ...
    def connection_string(self, credentials: BaseModel) -> str | None: ...
    def open(self, credentials: BaseModel, read_only: bool = True) -> Any: ...
    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple: ...
    def is_connection_error(self, exc: Exception) -> bool: ...
    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]: ...
    def table_exists(self, conn: Any, table_name: str) -> bool: ...
    def get_tables(self, conn: Any) -> list[str]: ...
    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]: ...
    def browse(
        self, conn: Any, catalog: str | None, schema: str | None
    ) -> list[dict]: ...
    def read_tables(self, conn: Any) -> list[TableInfo]:
        """Every table of the database, whatever its schema."""
        ...

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo: ...
    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]: ...
    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]: ...
    def table_expr(self, name: str) -> str:
        """A table as it is written after FROM. ``sales.orders`` has two parts."""
        ...

    def build_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        """The events with the names we use. ``source`` is what comes after FROM."""
        ...

    def prepend_events_cte(self, cte_body: str, query: str) -> str: ...
    def step(self, name: str, sql: str) -> str:
        """A step of a WITH in a long chain, where each one reads the one before."""
        ...

    def date_trunc(self, unit: str, col: str) -> str: ...
    def add_days(self, day: str, days: str) -> str: ...
    def window(self, name: str, definition: str) -> tuple[str, str]:
        """A window for several functions: what ``lead`` takes, and a clause.

        The clause comes after WHERE. It is empty where a window needs no name.
        """
        ...

    def lead(self, column: str, rows: int, window: str) -> str: ...
    def highest_first(self, expr: str) -> str:
        """What comes after ORDER BY. A row without a value is the last one."""
        ...

    def date_diff_days(self, start: str, end: str) -> str: ...
    def epoch_diff_seconds(self, start: str, end: str) -> str: ...
    def interval_minutes_exceeded(
        self, earlier: str, later: str, minutes: int
    ) -> str: ...
    def string_concat(self, *parts: str) -> str: ...
    def text(self, value: str) -> str:
        """A text between quotes, for a query that is kept. Otherwise use ``?``."""
        ...

    def cast_to_text(self, expr: str) -> str: ...
    def nested(self, expr: str | None) -> str:
        """A JSON, a STRUCT or a MAP, in the one type that it has beside other tables.

        ``json_extract_string`` reads it. ``None`` is for the rows that have nothing.
        """
        ...

    def as_timestamp(self, expr: str) -> str:
        """A day, or a text that has a date, as a moment."""
        ...

    def from_epoch(self, seconds: str) -> str:
        """The moment that comes this number of seconds after 1970."""
        ...

    def contains(self, expr: str) -> str: ...
    def to_number(self, expr: str) -> str:
        """The value as a number, or NULL when it is not one."""
        ...

    def json_extract_string(self, col: str, key: str) -> str: ...
    def extract_hour(self, col: str) -> str: ...
    def extract_day_of_week(self, col: str) -> str:
        """0 for Sunday, 6 for Saturday."""
        ...

    def extract_year(self, col: str) -> str: ...
    def extract_month(self, col: str) -> str: ...
    def extract_week(self, col: str) -> str: ...
    def extract_quarter(self, col: str) -> str: ...

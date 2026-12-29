"""Analytics database wrapper for stratif.io Analytics."""

import contextlib
import json
import re
import textwrap
from datetime import datetime
from functools import cached_property
from typing import TYPE_CHECKING, Any

import structlog
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from services.analytics.backends.base import DatabaseBackend, TooMuchToRead
from services.analytics.config import settings
from services.analytics.services import query_cache
from services.analytics.services.categories import infer_category
from services.analytics.services.credentials import read_credentials
from services.analytics.services.pool import _pool_evict, _pool_get
from services.analytics.services.validators import parse_date, to_sql_datetime

if TYPE_CHECKING:
    from collections.abc import Callable

    from sqlalchemy.ext.asyncio import AsyncSession

log = structlog.get_logger(__name__)

SAID = 300  # letters of what a warehouse answers: some repeat the whole query


def _words_of(error: Exception) -> str:
    """The first ones: then comes the line of a query that nobody has in front of them."""
    words = re.split(r"\n\s*\n|\n\s*LINE \d", str(error).strip(), maxsplit=1)[0]
    return textwrap.shorten(words, SAID, placeholder="…") or type(error).__name__


def refused(error: Exception) -> HTTPException:
    """What a page says when the warehouse does not run its query: its own words."""
    said = f"Your warehouse did not run this query: {_words_of(error)}"
    return HTTPException(400, said)


def not_there(error: Exception) -> HTTPException:
    """The same when nobody can run it: a server is off, a file or a password changed.

    The interface leads to the settings of the connection when it reads a 503.
    """
    return HTTPException(503, _words_of(error))


class AnalyticsDatabase:
    """Wraps a database connection and provides a uniform execute() interface."""

    def __init__(
        self,
        conn: Any,
        backend: DatabaseBackend,
        events_cte: str | None,
        filter_fields: list[dict] | None = None,
        filter_exprs: dict[str, str] | None = None,
        custom_props: list[dict] | None = None,
        custom_prop_exprs: dict[str, str] | None = None,
        session_timeout_minutes: int = 30,
        resurrection_window_days: int = 30,
        power_user_threshold_days: int = 4,
        available_columns: frozenset[str] | None = None,
        connection_id: str = "",
        is_set_up: bool = True,
    ):
        self._conn = conn
        self._backend = backend
        self.connection_id: str = connection_id
        self._is_set_up: bool = is_set_up
        self._filter_fields: list[dict] = filter_fields or []
        self._filter_exprs: dict[str, str] = filter_exprs or {}
        self._custom_props: list[dict] = custom_props or []
        self._custom_prop_exprs: dict[str, str] = custom_prop_exprs or {}
        self._session_timeout_minutes: int = session_timeout_minutes
        self._resurrection_window_days: int = resurrection_window_days
        self._power_user_threshold_days: int = power_user_threshold_days
        self._events_cte: str | None = events_cte
        # What keeps the events of some people only. Everybody's when it is None.
        self.people: tuple[str, str, list] | None = None
        self._available_columns: frozenset[str] | None = available_columns
        self._pooled: bool = False
        self._pool_key: tuple | None = None
        self._pool_factory: Callable[[], Any] | None = None

    @property
    def everybody(self) -> str:
        """The events of the connection, as they are written after FROM."""
        table = self._backend.table_expr("events")
        return f"{self._events_cte or f'(SELECT * FROM {table})'} AS everybody"

    def only(self, steps: str, theirs: str, values: list) -> None:
        """From now on, every query only finds the events of some people.

        ``theirs`` is the condition of these events, which reads the ``steps``.
        """
        self.people = steps, theirs, values

    def _on_events(self, query: str, params: list | None) -> tuple[str, list | None]:
        """The query, with what ``events`` means in it."""
        if not self.people:
            if self._events_cte:
                query = self._backend.prepend_events_cte(self._events_cte, query)
            return query, params
        steps, theirs, values = self.people
        events = f"(SELECT * FROM {self.everybody} WHERE {theirs})"
        query = self._backend.prepend_events_cte(events, query)
        rest = re.sub(r"^\s*WITH\s", "", query, count=1, flags=re.IGNORECASE)
        joined = f"{steps}, {rest}" if rest != query else f"{steps} {query}"
        return f"WITH {joined}", [*values, *(params or [])]

    def execute(self, query: str, params: list | None = None) -> list[tuple]:
        """The rows of a query, or those that it gave a few minutes ago.

        The pages of everybody ask the same things, often at the same time.
        """
        query, params = self._on_events(query, params)
        if not self.connection_id:
            return self._ask(query, params)
        rows = query_cache.once(
            self.connection_id, lambda: self._ask(query, params), query, params
        )
        return [*rows]

    def execute_now(self, query: str, params: list | None = None) -> list[tuple]:
        """The rows as they are now, for who looks at the last events."""
        return self._ask(*self._on_events(query, params))

    def _ask(self, query: str, params: list | None) -> list[tuple]:
        if settings.log_sql:
            log.debug(
                "sql_query",
                sql=query,
                params=params,
                dialect=self._backend.dialect_name,
            )
        try:
            return self._backend.execute(self._conn, query, params)
        except TooMuchToRead:
            # It already says what to do.
            raise
        except Exception as exc:
            if not (self._is_lost(exc) and self._pool_factory and self._pool_key):
                raise self._why(exc) from exc
            log.warning(
                "stale_pooled_connection", pool_key=self._pool_key, error=str(exc)
            )
            # The connection died, maybe not the warehouse: a fresh one asks once more.
            _pool_evict(self._pool_key, self._conn)
            try:
                self._conn, _ = _pool_get(self._pool_key, self._pool_factory)
            except Exception as closed:
                raise not_there(closed) from closed
            try:
                return self._backend.execute(self._conn, query, params)
            except Exception as again:
                raise self._why(again) from again

    def _is_lost(self, error: Exception) -> bool:
        return self._pooled and self._backend.is_connection_error(error)

    def _why(self, error: Exception) -> HTTPException:
        """What to answer when a query did not run."""
        if self._is_lost(error):
            return not_there(error)
        log.error("query_refused", error=str(error))
        is_found = self._is_set_up or self._has_events()
        return refused(error) if is_found else self._without_setup(error)

    def _has_events(self) -> bool:
        """Whether the table that is read without a setup is there."""
        try:
            names, _ = self.execute_with_columns("SELECT * FROM events LIMIT 0")
        except Exception:
            return False
        return {"user_id", "timestamp", "event_name"} <= {one.lower() for one in names}

    def _without_setup(self, error: Exception) -> HTTPException:
        """Only a table with the names that we expect is read without one.

        The interface leads to the setup when it reads a 409.
        """
        url = f"/api/connections/{self.connection_id}"
        return HTTPException(
            409,
            "This connection does not know where its events are. Open its setup, or "
            f"send what POST {url}/discover finds to PUT {url}/schema. "
            f"The warehouse said: {_words_of(error)}",
        )

    def columns(self) -> list[str]:
        """The names that a query on ``events`` can read."""
        try:
            return self.execute_with_columns("SELECT * FROM events LIMIT 0")[0]
        except TooMuchToRead:
            raise
        except Exception as exc:
            raise self._why(exc) from exc

    def execute_with_columns(
        self, query: str, params: list | None = None
    ) -> tuple[list[str], list[tuple]]:
        """The names of the columns, and the rows. For what people write themselves.

        On a connection of its own: what somebody sets is not for the other pages, and
        they do not wait for a long query.
        """
        query, params = self._on_events(query, params)
        if not (self._pooled and self._pool_factory):
            return self._backend.execute_with_columns(self._conn, query, params)
        with contextlib.closing(self._pool_factory()) as conn:
            return self._backend.execute_with_columns(conn, query, params)

    def get_dialect(self) -> str:
        """Backward-compatible: returns dialect string for sql_builder callers."""
        return self._backend.dialect_name

    def table_exists(self, table_name: str) -> bool:
        return self._backend.table_exists(self._conn, table_name)

    def build_filter_clauses(self, filters: dict) -> tuple[list[str], list]:
        """SQL conditions and their values. ``|`` separates the values of a field."""
        exprs = {
            **self._custom_prop_exprs,
            **self._filter_exprs,
            "user_id": "user_id",
            "event_name": "event_name",
        }
        where_clauses: list[str] = []
        params: list = []
        for field, value in filters.items():
            if isinstance(value, dict | list):
                raise HTTPException(
                    400, f"Write the values of {field!r} as one text: US|FR"
                )
            # A program writes them in JSON: no is `false`, and zero is a value.
            text = json.dumps(value) if isinstance(value, bool) else str(value)
            values = [v for v in text.split("|") if v and value is not None]
            if not values:
                continue
            if field not in exprs:
                raise HTTPException(400, f"Unknown property: {field!r}")
            expr = self.comparable(exprs[field])
            if len(values) > 1:
                placeholders = ", ".join("?" * len(values))
                where_clauses.append(f"{expr} IN ({placeholders})")
                params.extend(values)
            else:
                where_clauses.append(f"{expr} = ?")
                params.append(values[0])
        return where_clauses, params

    def between(
        self, start_date: str | None, end_date: str | None, column: str = "timestamp"
    ) -> tuple[list[str], list]:
        """SQL conditions that keep a period, both ends included, and their values.

        A date without a time is a whole day.
        """
        conditions: list[str] = []
        params: list = []
        if start := parse_date(start_date):
            conditions.append(f"{column} >= ?")
            params.append(self.moment(to_sql_datetime(start, "00:00:00")))
        if end := parse_date(end_date):
            conditions.append(f"{column} <= ?")
            params.append(self.moment(to_sql_datetime(end, "23:59:59")))
        return conditions, params

    def moment(self, when: datetime | str) -> str:
        """``2024-01-16 10:00:00``, written like the dates of the events.

        SQLite compares them as texts, and some have a T between the day and the time.
        """
        return str(when).replace(" ", self._date_separator)

    @cached_property
    def _date_separator(self) -> str:
        if not self._backend.dates_are_texts:
            return " "
        first = self.execute(
            "SELECT timestamp FROM events WHERE timestamp IS NOT NULL LIMIT 1"
        )
        return "T" if first and "T" in str(first[0][0]) else " "

    def contains(self, column: str) -> str:
        """SQL condition: ``column`` contains the text bound to its ``?``.

        Capitals do not matter, and ``%`` and ``_`` have no special meaning.
        """
        return self._backend.contains(column)

    def quote(self, name: str) -> str:
        """The name of a column, between the quotes of the engine."""
        mark = self._backend.identifier_quote_char
        return f"{mark}{name.replace(mark, mark * 2)}{mark}"

    def to_number(self, expr: str) -> str:
        """SQL number written in ``expr``, or NULL when it is not one."""
        return self._backend.to_number(expr)

    def as_timestamp(self, expr: str) -> str:
        """SQL moment of a day, or of a text that has a date.

        ``NULL`` becomes one too: a union wants the same type in each of its lines.
        """
        return self._backend.as_timestamp(expr)

    def as_text(self, expr: str) -> str:
        """SQL text of a value of any kind."""
        return self._backend.cast_to_text(expr)

    @property
    def reads_are_paid(self) -> bool:
        """Whether a query costs what it reads: no look that a page can do without."""
        return getattr(self._backend, "reads_are_paid", False)

    def comparable(self, expr: str) -> str:
        """SQL value of a property, to compare it with a text."""
        return self.as_text(expr) if has_strict_types(self._backend) else expr

    def seconds_between(self, start: str, end: str) -> str:
        """SQL number: the seconds from a moment to a later one."""
        return self._backend.epoch_diff_seconds(start, end)

    def minutes_exceeded(self, start: str, end: str, minutes: int) -> str:
        """SQL condition: more than this number of minutes went by between two moments."""
        return self._backend.interval_minutes_exceeded(start, end, minutes)

    def add_days(self, day: str, days: str) -> str:
        """SQL date that comes this number of days after ``day``."""
        return self._backend.add_days(day, days)

    def first_day(self, unit: str, column: str) -> str:
        """SQL date: the first day of the week, the month... that has this moment."""
        if unit == "day":
            return f"DATE({column})"
        return f"DATE({self._backend.date_trunc(unit, column)})"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        """A window for several functions: what `lead` takes, and a last clause."""
        return self._backend.window(name, definition)

    def lead(self, column: str, rows: int, window: str) -> str:
        """SQL of the value that a column has some rows further in the window.

        Past the last row, it is NULL or an empty value: there, the lead of 1 is not 1.
        """
        return self._backend.lead(column, rows, window)

    def highest_first(self, expr: str) -> str:
        """What comes after ORDER BY. A row without a value is the last one."""
        return self._backend.highest_first(expr)

    def extract_hour(self, column: str) -> str:
        """SQL number of the hour of a moment, from 0 to 23."""
        return self._backend.extract_hour(column)

    def extract_day_of_week(self, column: str) -> str:
        """SQL number of the day of the week: 0 for Sunday, 6 for Saturday."""
        return self._backend.extract_day_of_week(column)

    def step(self, name: str, sql: str) -> str:
        """SQL of a step of a WITH in a long chain, where each one reads the one before."""
        return self._backend.step(name, sql)

    def get_filter_exprs(self) -> dict[str, str]:
        return self._filter_exprs

    def get_filter_options(self) -> dict[str, list[str]]:
        """Return distinct values for configured filter fields (one query per field)."""
        options: dict[str, list[str]] = {}
        for ff in self._filter_fields:
            ref = ff.get("ref", "")
            field = ff.get("field", "")
            key = ref if ref else field  # use ref for new entries, field for legacy
            expr = self._filter_exprs.get(key)
            if not expr:
                continue
            expr = self.comparable(expr)
            try:
                rows = self.execute(
                    f"SELECT {expr} AS v, COUNT(*) AS n FROM events "
                    f"WHERE {expr} IS NOT NULL GROUP BY {expr} ORDER BY n DESC LIMIT 200"
                )
                options[key] = [str(row[0]) for row in rows if row[0] is not None]
            except Exception as _exc:
                log.warning("filter_options_query_failed", key=key, error=str(_exc))
                options[key] = []
        return options

    def get_field_options(self, field: str) -> list[str]:
        """Return distinct values for a field, sampling up to 50k rows for speed."""
        expr = self._filter_exprs.get(field) or self._custom_prop_exprs.get(field)
        if not expr:
            raise HTTPException(400, f"Unknown property: {field!r}")
        expr = self.comparable(expr)
        try:
            # Use a sampled subquery so JSON extractions on huge SQLite tables don't stall
            rows = self.execute(
                f"SELECT v, COUNT(*) AS n FROM "
                f"(SELECT {expr} AS v FROM events LIMIT 50000) t "
                f"WHERE v IS NOT NULL GROUP BY v ORDER BY n DESC LIMIT 200"
            )
            return sorted(str(row[0]) for row in rows if row[0] is not None)
        except Exception:
            return []

    def has_column(self, col: str) -> bool:
        if self._available_columns is not None:
            return col in self._available_columns
        if self._events_cte is not None:
            # CTE is active — available_columns reflects the underlying table, not what
            # the CTE selects. Core fields are always in the CTE; for everything else
            # only root-level paths from custom_props are exposed.
            if col in ("user_id", "timestamp", "event_name"):
                return True
            root_cols = {
                p["path"].split(".")[0].lower()
                for p in self._custom_props
                if "path" in p
            }
            return col in root_cols
        return True

    def close(self) -> None:
        if self._pooled:
            return
        with contextlib.suppress(Exception):
            self._conn.close()

    def __enter__(self) -> "AnalyticsDatabase":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()

    def get_custom_prop_exprs(self) -> dict[str, str]:
        return self._custom_prop_exprs

    def has_property(self, name: str) -> bool:
        """Its own properties, and what its filters are about."""
        return name in self._custom_prop_exprs or name in self._filter_exprs

    def get_property_expr(self, name: str) -> str:
        """SQL value of a property of the connection. Any other name is a 400."""
        if not self.has_property(name):
            raise HTTPException(status_code=400, detail=f"Unknown property: {name!r}")
        return {**self._filter_exprs, **self._custom_prop_exprs}[name]

    def get_custom_properties(self) -> list[dict]:
        return self._custom_props

    def get_session_timeout_minutes(self) -> int:
        return self._session_timeout_minutes

    def get_resurrection_window_days(self) -> int:
        return self._resurrection_window_days

    def get_power_user_threshold_days(self) -> int:
        return self._power_user_threshold_days


def has_strict_types(backend: DatabaseBackend) -> bool:
    """Whether ``12 = '12'`` is an error, and not only false or true."""
    return getattr(backend, "types_are_strict", False)


def source_of_events(backend: DatabaseBackend, table: str, query: str) -> str:
    """What the events are read from, as it is written after FROM."""
    # A query has its own lines: the last one can be a comment.
    return f"(\n{query}\n) AS source" if query else backend.table_expr(table)


async def open_analytics_db(
    connection_id: str,
    session: "AsyncSession",
    registry: "dict[str, DatabaseBackend]",
) -> AnalyticsDatabase:
    """Open a schema-mapped analytics DB for the given connection ID."""
    from sqlalchemy import select
    from sqlalchemy.orm import selectinload

    from services.analytics.product_db.models import (
        Connection,
        ConnectionFilterConfig,
        ConnectionSchemaConfig,
    )
    from services.analytics.services.crypto import decrypt_credentials

    result = await session.execute(
        select(Connection)
        .options(
            selectinload(Connection.schema_config).selectinload(
                ConnectionSchemaConfig.custom_properties
            ),
            selectinload(Connection.filter_config).selectinload(
                ConnectionFilterConfig.filter_fields
            ),
        )
        .where(Connection.id == connection_id)
    )
    conn_obj = result.scalar_one_or_none()
    if not conn_obj:
        raise HTTPException(status_code=404, detail="Connection not found")

    db_type: str = conn_obj.db_type
    if db_type not in registry:
        raise HTTPException(status_code=400, detail=f"Unsupported db_type: {db_type!r}")
    backend = registry[db_type]

    creds = decrypt_credentials(conn_obj.credentials_encrypted)
    credentials = read_credentials(backend, creds)

    schema_config = conn_obj.schema_config
    uid_f = schema_config.user_id_field if schema_config else "user_id"
    ts_f = schema_config.timestamp_field if schema_config else "timestamp"
    en_f = schema_config.event_name_field if schema_config else "event_name"
    events_table = (
        schema_config.events_table
        if schema_config and schema_config.events_table
        else "events"
    )
    events_query: str = schema_config.events_query if schema_config else ""
    source = source_of_events(backend, events_table, events_query)
    custom_props: list[dict] = (
        [
            {
                "id": p.id,
                "name": p.name,
                "path": p.path,
                "type": p.type,
                "category": p.category or infer_category(p.name),
            }
            for p in sorted(schema_config.custom_properties, key=lambda x: x.sort_order)
        ]
        if schema_config
        else []
    )
    session_timeout_minutes: int = (
        schema_config.session_timeout_minutes if schema_config else 30
    )
    resurrection_window_days: int = (
        schema_config.resurrection_window_days if schema_config else 30
    )
    power_user_threshold_days: int = (
        schema_config.power_user_threshold_days if schema_config else 4
    )

    needs_remap = (
        uid_f != "user_id"
        or ts_f != "timestamp"
        or en_f != "event_name"
        or events_table != "events"
        or bool(events_query)
        # The events have the types that the pages compare.
        or has_strict_types(backend)
    )

    filter_config = conn_obj.filter_config
    filter_fields: list[dict] = (
        [
            {"ref": f.ref, "field": f.field, "label": f.label, "icon": f.icon}
            for f in sorted(filter_config.filter_fields, key=lambda x: x.sort_order)
        ]
        if filter_config
        else []
    )

    _iq = backend.identifier_quote_char

    # The columns that say who people are: only filters read them, and no page shows them.
    _identity_columns: dict[str, str] = {
        f"${key}": column
        for key in (
            "email_field",
            "first_name_field",
            "last_name_field",
            "date_of_birth_field",
            "phone_field",
        )
        if schema_config and (column := getattr(schema_config, key, None))
    }
    _system_columns = {
        "$user_id_field": uid_f,
        "$event_name_field": en_f,
        "$timestamp_field": ts_f,
        **_identity_columns,
    }
    _src_to_std_name = {uid_f: "user_id", ts_f: "timestamp", en_f: "event_name"}

    _resolve_expr = getattr(backend, "resolve_prop_expr", None)
    _get_col_types = getattr(backend, "get_column_types", None)
    _build_typed_cte = getattr(backend, "build_typed_events_cte", None)

    def _resolve(path: str, col_types: dict[str, str]) -> str:
        if path in _src_to_std_name:
            return _src_to_std_name[path]
        if _resolve_expr is not None:
            return _resolve_expr(path, col_types)
        column, _, key = path.partition(".")
        column = f"{_iq}{column}{_iq}"
        return backend.json_extract_string(column, key) if key else column

    def _build_exprs(
        col_types: dict[str, str],
    ) -> tuple[dict[str, str], dict[str, str]]:
        """Build custom_prop_exprs and filter_exprs given column type info."""
        prop_exprs: dict[str, str] = {
            p["name"]: _resolve(p["path"], col_types)
            for p in custom_props
            if "name" in p and "path" in p
        }
        f_exprs: dict[str, str] = {}

        _prop_by_id: dict[str, dict] = {p["id"]: p for p in custom_props if "id" in p}

        for ff in filter_fields:
            ref = ff.get("ref", "")
            field = ff.get("field", "")  # legacy fallback key

            if ref.startswith("$"):
                # System field: "$user_id_field" → schema_config.user_id_field → col name
                if ref in _system_columns:
                    f_exprs[ref] = _resolve(_system_columns[ref], col_types)
            elif ref and ref in _prop_by_id:
                # UUID ref: look up custom property by id
                prop = _prop_by_id[ref]
                f_exprs[ref] = _resolve(prop["path"], col_types)
            else:
                # Legacy fallback: use field string (old path-based lookup)
                if not field:
                    continue  # stale ref — custom property deleted, skip
                f_exprs[field] = prop_exprs.get(field) or _resolve(field, col_types)
        return prop_exprs, f_exprs

    _filtered = [
        {"path": _identity_columns[ff["ref"]]}
        for ff in filter_fields
        if ff["ref"] in _identity_columns
    ]

    def _events_cte(col_types: dict[str, str]) -> str | None:
        named = (source, uid_f, ts_f, en_f, custom_props + _filtered)
        if _build_typed_cte is not None:
            return _build_typed_cte(*named, col_types)
        return backend.build_events_cte(*named) if needs_remap else None

    def _get_available_columns(
        conn: object, col_types: dict[str, str]
    ) -> frozenset[str] | None:
        """Of a table read as it is: otherwise the settings already say them."""
        if needs_remap:
            return None
        return frozenset(col_types) or backend.get_table_columns(conn, source) or None

    pool_key = (
        backend.pool_key(connection_id, credentials) if backend.use_pool else None
    )

    def factory() -> Any:
        return backend.open(credentials, read_only=True)

    def connect() -> AnalyticsDatabase:
        try:
            conn, kept = _pool_get(pool_key, factory) if pool_key else (factory(), {})
        except Exception as exc:
            log.warning("warehouse_not_there", error=str(exc), exc_info=True)
            raise not_there(exc) from exc

        # Asked once per connection: it is one more round trip to the warehouse.
        if _get_col_types and source not in kept:
            kept[source] = _get_col_types(conn, source)
        col_types: dict[str, str] = kept.get(source, {})
        custom_prop_exprs, filter_exprs = _build_exprs(col_types)

        db = AnalyticsDatabase(
            conn,
            backend,
            events_cte=_events_cte(col_types),
            available_columns=_get_available_columns(conn, col_types),
            filter_fields=filter_fields,
            filter_exprs=filter_exprs,
            custom_props=custom_props,
            custom_prop_exprs=custom_prop_exprs,
            session_timeout_minutes=session_timeout_minutes,
            resurrection_window_days=resurrection_window_days,
            power_user_threshold_days=power_user_threshold_days,
            connection_id=connection_id,
            is_set_up=schema_config is not None,
        )
        db._pooled = backend.use_pool
        db._pool_key = pool_key
        db._pool_factory = factory
        return db

    # In a thread: a warehouse that is slow to answer must not stop everyone else.
    return await run_in_threadpool(connect)

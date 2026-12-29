"""Events API endpoints."""

import json
from datetime import datetime
from typing import Any, TypedDict

from fastapi import Depends, Path, Query

from services.analytics.api.described import (
    DescribedRouter,
    Id,
    Queries,
    Sql,
    described,
)
from services.analytics.api.events_db import (
    EVENT,
    EndDate,
    EventsDb,
    Filters,
    StartDate,
)
from services.analytics.core.auth import get_current_user
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.validators import (
    interpolate_sql,
    one_of,
    parse_filters,
)

router = DescribedRouter(prefix="/api", dependencies=[Depends(get_current_user)])


@described
class Event(TypedDict):
    user_id: Id | None
    """Who did it."""
    event_name: Id | None
    """What they did."""
    timestamp: str
    """When, with the clock of the database."""
    properties: dict[str, Any]
    """What else is known of it: a country, a price…"""


@described
class EventNames(TypedDict):
    sql: Sql
    events: list[Id | None]
    """Every name, in alphabetical order."""


@described
class CountedEvent(TypedDict):
    name: Id | None
    """Its name."""
    count: int
    """How many times people did it."""


@described
class TopEvents(TypedDict):
    sql: Sql
    data: list[CountedEvent]
    """The most common one first."""


@described
class PageOfEvents(TypedDict):
    sql: Queries
    total: int
    """How many events there are in all, on every page."""
    limit: int
    """How many this page can have."""
    offset: int
    """How many come before this page."""
    data: list[Event]
    """The events of this page."""


@described
class EventsOfSomebody(TypedDict):
    sql: Sql
    user_id: str
    """Whose events they are."""
    limit: int
    """How many this page can have."""
    offset: int
    """How many come before this page."""
    data: list[Event]
    """Their events, the newest first."""


# The fields that sort events, and how each one decides between equal events.
SORTS = {
    "timestamp": "timestamp DESC",
    "user_id": "user_id",
    "event_name": "event_name",
}


def _properties(db: AnalyticsDatabase) -> dict[str, str]:
    """SQL of the properties of an event, by name.

    Those of the connection, and the fields that are only filters. The other filters
    are already there: they have the id of a property instead of a name. Those that say
    who people are, as ``$email_field``, are on no page.
    """
    exprs = db.get_custom_prop_exprs()
    selected = {*SORTS, *exprs.values()}
    only_filters = {
        field: expr
        for field, expr in db.get_filter_exprs().items()
        if not field.startswith("$") and not {field, expr} & selected
    }
    return {**exprs, **only_filters}


def _page_of_events(
    db: AnalyticsDatabase,
    where_clause: str,
    params: list,
    limit: int,
    offset: int,
    sort_field: str = "timestamp",
    direction: str = "DESC",
) -> tuple[str, list[Event]]:
    """SQL of a page of events, and these events with their properties.

    Equal events always come in the same order: a page goes on where the one before
    it stopped.
    """
    raw = "properties" if db.has_column("properties") else "NULL"
    # Some engines cannot select the same column twice, or two columns of one name.
    exprs = {name: expr for name, expr in _properties(db).items() if name != raw}
    values = [
        f"{expr} AS property_{number}" for number, expr in enumerate(exprs.values())
    ]
    columns = ["user_id", "event_name", "timestamp", raw, *values]
    then = [sql for field, sql in SORTS.items() if field != sort_field]
    query = f"""
        SELECT {", ".join(columns)}
        FROM events
        {where_clause}
        ORDER BY {", ".join([f"{sort_field} {direction}", *then])}
        LIMIT ? OFFSET ?
        """
    params = [*params, limit, offset]

    def properties_of(row: tuple) -> dict:
        found = json.loads(row[3]) if isinstance(row[3], str) else row[3]
        values = zip(exprs, row[4:], strict=True)
        return {
            **(found if isinstance(found, dict) else {}),
            **{name: value for name, value in values if value is not None},
        }

    return interpolate_sql(query, params), [
        {
            "user_id": row[0],
            "event_name": row[1],
            "timestamp": row[2].isoformat()
            if isinstance(row[2], datetime)
            else str(row[2]),
            "properties": properties_of(row),
        }
        for row in db.execute_now(query, params)
    ]


@router.get("/events", tags=["Data"], summary="The names of the events")
def get_events(db: EventsDb) -> EventNames:
    """Every thing that people can do, by its name."""
    query = "SELECT DISTINCT event_name FROM events ORDER BY event_name"
    result = db.execute(query)
    return {"sql": query.strip(), "events": [row[0] for row in result]}


@router.get("/events/top", tags=["Behavior"], summary="The most common events")
def get_top_events(
    db: EventsDb,
    limit: int = Query(5, description="How many events", ge=1, le=20),
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> TopEvents:
    """What people do the most, and how many times."""
    where_clauses, params = db.between(start_date, end_date)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(parse_filters(filters))
        where_clauses.extend(filter_clauses)
        params.extend(filter_params)

    where_clause = "WHERE " + " AND ".join(where_clauses) if where_clauses else ""
    params.append(limit)

    query = f"""
        SELECT event_name, COUNT(*) AS count
        FROM events
        {where_clause}
        GROUP BY event_name
        ORDER BY count DESC
        LIMIT ?
        """
    result = db.execute(query, params)
    return {
        "sql": interpolate_sql(query, params),
        "data": [{"name": row[0], "count": row[1]} for row in result],
    }


@router.get("/raw/events", tags=["Data"], summary="The events, one by one")
def get_raw_events(
    db: EventsDb,
    limit: int = Query(100, description="How many events in a page", ge=1, le=1000),
    offset: int = Query(0, description="How many events to skip", ge=0),
    event_name: str | None = Query(
        None,
        description="Only this event. Several ones: `signup|purchase`",
        json_schema_extra=EVENT,
    ),
    user_id: str | None = Query(
        None,
        description="Only the people whose id has this text. Several ids: `ann|bob`",
    ),
    sort_order: str = Query(
        "desc", description="Which way", json_schema_extra={"enum": ["asc", "desc"]}
    ),
    sort_field: str = Query(
        "timestamp",
        description="What puts them in order",
        json_schema_extra={"enum": [*SORTS]},
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> PageOfEvents:
    """What is in the database, a page after the other, as a table that you export."""
    where_clauses, params = db.between(start_date, end_date)
    if event_name:
        event_names = [v for v in event_name.split("|") if v]
        if len(event_names) > 1:
            placeholders = ", ".join("?" * len(event_names))
            where_clauses.append(f"event_name IN ({placeholders})")
            params.extend(event_names)
        else:
            where_clauses.append("event_name = ?")
            params.append(event_name)
    if user_id:
        user_ids = [v for v in user_id.split("|") if v]
        if len(user_ids) > 1:
            placeholders = ", ".join("?" * len(user_ids))
            where_clauses.append(f"user_id IN ({placeholders})")
            params.extend(user_ids)
        else:
            where_clauses.append(db.contains("user_id"))
            params.append(user_id)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(parse_filters(filters))
        where_clauses.extend(filter_clauses)
        params.extend(filter_params)

    where_clause = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""
    sort_field = one_of("sort_field", sort_field, SORTS)
    direction = one_of("sort_order", sort_order, ("asc", "desc")).upper()

    count_query = f"SELECT COUNT(*) FROM events {where_clause}"
    total = db.execute_now(count_query, params)[0][0]
    query, events = _page_of_events(
        db, where_clause, params, limit, offset, sort_field, direction
    )
    return {
        "sql": [interpolate_sql(count_query, params), query],
        "total": total,
        "limit": limit,
        "offset": offset,
        "data": events,
    }


@router.get("/users/{user_id}/events", tags=["People"], summary="What somebody did")
def get_user_events(
    db: EventsDb,
    user_id: str = Path(description="Their id, as in `/api/users`"),
    limit: int = Query(100, description="How many events in a page", ge=1, le=500),
    offset: int = Query(0, description="How many events to skip", ge=0),
) -> EventsOfSomebody:
    """All that one person did, the newest first."""
    query, events = _page_of_events(db, "WHERE user_id = ?", [user_id], limit, offset)
    return {
        "sql": query,
        "user_id": user_id,
        "limit": limit,
        "offset": offset,
        "data": events,
    }

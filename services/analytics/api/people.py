"""People API — user list endpoint."""

from datetime import datetime
from typing import TypedDict

import structlog
from fastapi import Depends, Query
from structlog.stdlib import BoundLogger

from services.analytics.api.described import DescribedRouter, Id, Sql, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import interpolate_sql, parse_filters

log: BoundLogger = structlog.get_logger(__name__)

router = DescribedRouter(
    prefix="/api", tags=["People"], dependencies=[Depends(get_current_user)]
)


@described
class Person(TypedDict):
    user_id: Id | None
    """Their id."""
    event_count: int
    """How many things they did in the period."""
    first_seen: str
    """When they came first in the period."""
    last_seen: str
    """When they came last in the period."""


@described
class PageOfPeople(TypedDict):
    sql: Sql
    total: int
    """How many people there are in all, on every page."""
    limit: int
    """How many this page can have."""
    offset: int
    """How many come before this page."""
    data: list[Person]
    """The people of this page."""


@router.get("/users", summary="The people")
def list_users(
    db: EventsDb,
    start_date: StartDate = None,
    end_date: EndDate = None,
    limit: int = Query(50, description="How many people in a page", ge=1, le=200),
    offset: int = Query(0, description="How many people to skip", ge=0),
    filters: Filters = None,
    search: str | None = Query(None, description="A text that their id has"),
) -> PageOfPeople:
    """Who came, the last seen first, and how much they did."""
    where_clauses, params = db.between(start_date, end_date)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(parse_filters(filters))
        where_clauses.extend(filter_clauses)
        params.extend(filter_params)
    if search:
        where_clauses.append(db.contains("user_id"))
        params.append(search)

    where_clause = "WHERE " + " AND ".join(where_clauses) if where_clauses else ""

    query = f"""
        SELECT
            user_id,
            COUNT(*) AS event_count,
            MIN(timestamp) AS first_seen,
            MAX(timestamp) AS last_seen,
            COUNT(*) OVER () AS total
        FROM events
        {where_clause}
        GROUP BY user_id
        ORDER BY last_seen DESC, user_id
        LIMIT ? OFFSET ?
    """

    def _fmt(val: object) -> str:
        if isinstance(val, datetime):
            return val.isoformat()
        return str(val)

    result = db.execute(query, params + [limit, offset])
    # A page after the last one has no row to carry the total: ask the first one.
    counted = result or (db.execute(query, params + [1, 0]) if offset else [])
    return {
        "sql": interpolate_sql(query, params + [limit, offset]),
        "total": counted[0][4] if counted else 0,
        "limit": limit,
        "offset": offset,
        "data": [
            {
                "user_id": row[0],
                "event_count": row[1],
                "first_seen": _fmt(row[2]),
                "last_seen": _fmt(row[3]),
            }
            for row in result
        ],
    }

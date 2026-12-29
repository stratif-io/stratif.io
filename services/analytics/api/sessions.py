"""Sessions API endpoints."""

from typing import TypedDict

from fastapi import Depends, Query

from services.analytics.api.described import (
    DescribedRouter,
    Id,
    Queries,
    Sql,
    described,
)
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import interpolate_sql, parse_filters
from services.analytics.services.views import session_ctes

router = DescribedRouter(prefix="/api", dependencies=[Depends(get_current_user)])


@described
class Visit(TypedDict):
    session_id: str
    """The id of the visit."""
    user_id: Id | None
    """Who came."""
    start_time: str
    """When it started."""
    duration_sec: float
    """The seconds between its first event and its last one."""
    event_count: int
    """How many things were done."""


@described
class PageOfVisits(TypedDict):
    sql: Queries
    total: int
    """How many visits there are in all, on every page."""
    limit: int
    """How many this page can have."""
    offset: int
    """How many come before this page."""
    data: list[Visit]
    """The visits of this page, the newest first."""


@described
class VisitsInShort(TypedDict):
    total_sessions: int
    """How many visits."""
    avg_duration_sec: float
    """The seconds of a visit, on average."""
    avg_events_per_session: float
    """What is done in a visit, on average."""


@described
class Visits(TypedDict):
    sql: Sql
    data: list[VisitsInShort]
    """A single row, with the numbers."""


@router.get("/raw/sessions", tags=["Data"], summary="The visits, one by one")
def get_raw_sessions(
    db: EventsDb,
    limit: int = Query(20, description="How many visits in a page", ge=1, le=200),
    offset: int = Query(0, description="How many visits to skip", ge=0),
    start_date: StartDate = None,
    end_date: EndDate = None,
) -> PageOfVisits:
    """A visit ends when nothing is done for some time: 30 minutes, unless the setup of the
    connection says something else.
    """
    timeout = db.get_session_timeout_minutes()
    where, params = db.between(start_date, end_date, "ds.start_time")
    where_sql = ("WHERE " + " AND ".join(where)) if where else ""

    ctes = session_ctes(timeout, db)
    count_query = f"WITH {ctes} SELECT COUNT(*) FROM derived_sessions ds {where_sql}"
    total_row = db.execute(count_query, params or None)
    total = total_row[0][0] if total_row else 0

    data_query = f"""
        WITH {ctes}
        SELECT
            ds.session_id,
            ds.user_id,
            ds.start_time,
            ds.duration_sec,
            ds.event_count
        FROM derived_sessions ds
        {where_sql}
        ORDER BY ds.start_time DESC
        LIMIT ? OFFSET ?
        """
    rows = db.execute(data_query, (params or []) + [limit, offset])

    return {
        "sql": [
            interpolate_sql(count_query, params or []),
            interpolate_sql(data_query, (params or []) + [limit, offset]),
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
        "data": [
            {
                "session_id": row[0],
                "user_id": row[1],
                "start_time": row[2].isoformat()
                if hasattr(row[2], "isoformat")
                else str(row[2]),
                "duration_sec": round(float(row[3] or 0), 2),
                "event_count": row[4] or 0,
            }
            for row in rows
        ],
    }


@router.get("/sessions/summary", tags=["Overview"], summary="The visits")
def get_sessions_summary(
    db: EventsDb,
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> Visits:
    """How many visits, how long they last, and what is done in one.

    `filters` keeps every visit of the people who have such an event in the period. For the
    visits that have one, ask `/api/mission-control/metric` for `total_sessions`.
    """
    event_where, params = db.between(start_date, end_date)
    filter_clauses: list[str] = []
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(parse_filters(filters))
        event_where.extend(filter_clauses)
        params.extend(filter_params)

    event_where_sql = "WHERE " + " AND ".join(event_where) if event_where else ""

    # Session date window: restrict to sessions that started in the date range.
    session_where, session_params = db.between(start_date, end_date, "ds.start_time")
    if filters and filter_clauses:
        session_where.append(
            f"ds.user_id IN (SELECT DISTINCT user_id FROM events {event_where_sql})"
        )

    session_where_sql = "WHERE " + " AND ".join(session_where) if session_where else ""
    all_params = session_params + (params if filters and filter_clauses else [])

    timeout = db.get_session_timeout_minutes()

    summary_query = f"""
        WITH {session_ctes(timeout, db)}
        SELECT
            COUNT(*) AS total_sessions,
            AVG(ds.duration_sec) AS avg_duration_sec,
            AVG(ds.event_count) AS avg_events_per_session
        FROM derived_sessions ds
        {session_where_sql}
        """
    rows = db.execute(summary_query, all_params or None)

    row = rows[0] if rows else (0, 0.0, 0.0)
    return {
        "sql": interpolate_sql(summary_query, all_params or []),
        "data": [
            {
                "total_sessions": row[0] or 0,
                "avg_duration_sec": round(float(row[1] or 0), 2),
                "avg_events_per_session": round(float(row[2] or 0), 2),
            }
        ],
    }

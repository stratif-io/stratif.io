"""Conversion API endpoints."""

from typing import TypedDict

from fastapi import Depends, Query

from services.analytics.api.described import DescribedRouter, Sql, described
from services.analytics.api.events_db import EVENT, EndDate, EventsDb, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import interpolate_sql

router = DescribedRouter(
    prefix="/api", tags=["Conversion"], dependencies=[Depends(get_current_user)]
)


@described
class Converted(TypedDict):
    total_users: int
    """How many did the first event."""
    converted_users: int
    """How many of them then did the other one."""
    conversion_rate_percent: float
    """Their share, from 0 to 100."""


@described
class Conversion(TypedDict):
    sql: Sql
    entry_event: str
    """The first event."""
    goal_event: str
    """The other one."""
    data: list[Converted]
    """A single row, with the numbers."""


@router.get("/conversion", summary="From one event to another")
def get_conversion(
    db: EventsDb,
    entry_event: str = Query(
        "Home", description="What people do first", json_schema_extra=EVENT
    ),
    goal_event: str = Query(
        "Purchase", description="What they do then", json_schema_extra=EVENT
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
) -> Conversion:
    """How many people do an event after another one, whatever they do in between."""
    date_clauses, date_params = db.between(start_date, end_date)
    date_filter = (" AND " + " AND ".join(date_clauses)) if date_clauses else ""

    # Two parameterised event_name bindings (entry, goal), each followed by date params.
    # Uses JOIN on a pre-aggregated CTE instead of correlated subqueries for broad
    # dialect compatibility — ClickHouse rejects correlated references to outer columns.
    all_params = [entry_event] + date_params + [goal_event] + date_params

    query = f"""
        WITH entry_times AS (
            SELECT user_id, MIN(timestamp) AS first_entry
            FROM events
            WHERE event_name = ?{date_filter}
            GROUP BY user_id
        ),
        converted_users AS (
            SELECT DISTINCT e.user_id
            FROM events e
            JOIN entry_times et ON e.user_id = et.user_id
            WHERE e.event_name = ?{date_filter}
            AND e.timestamp > et.first_entry
        )
        SELECT
            (SELECT COUNT(*) FROM entry_times)     AS total_users,
            (SELECT COUNT(*) FROM converted_users) AS converted_users
    """

    result = db.execute(query, all_params)
    total_users = result[0][0]
    converted_users = result[0][1]
    conversion_rate = (converted_users / total_users * 100) if total_users > 0 else 0

    return {
        "sql": interpolate_sql(query, all_params),
        "entry_event": entry_event,
        "goal_event": goal_event,
        "data": [
            {
                "total_users": total_users,
                "converted_users": converted_users,
                "conversion_rate_percent": round(conversion_rate, 2),
            }
        ],
    }

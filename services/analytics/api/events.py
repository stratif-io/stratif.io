"""Events API endpoints."""

import json
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from services.analytics.core.auth import get_current_user
from services.analytics.services import get_analytics_db
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql

router = APIRouter(
    prefix="/api", tags=["events"], dependencies=[Depends(get_current_user)]
)

# The fields that sort events, and how each one decides between equal events.
SORTS = {
    "timestamp": "timestamp DESC",
    "user_id": "user_id",
    "event_name": "event_name",
}


def _properties(db: AnalyticsDatabase) -> dict[str, str]:
    """SQL of the properties of an event, by name.

    Those of the connection, and the fields that are only filters. The other filters
    are already there: they have the id of a property instead of a name.
    """
    exprs = db.get_custom_prop_exprs()
    selected = {*SORTS, *exprs.values()}
    only_filters = {
        field: expr
        for field, expr in db.get_filter_exprs().items()
        if not {field, expr} & selected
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
) -> tuple[str, list[dict]]:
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
        for row in db.execute(query, params)
    ]


@router.get("/events")
def get_events(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
) -> dict:
    """Get distinct event names for filtering."""
    query = "SELECT DISTINCT event_name FROM events ORDER BY event_name"
    result = db.execute(query)
    return {"sql": query.strip(), "events": [row[0] for row in result]}


@router.get("/events/top")
def get_top_events(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    limit: int = Query(5, description="Number of top events to return", ge=1, le=20),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
) -> dict:
    """Get top events by occurrence count within date range."""
    where_clauses, params = db.between(start_date, end_date)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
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


@router.get("/raw/events")
def get_raw_events(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    limit: int = Query(100, description="Number of rows to return", ge=1, le=1000),
    offset: int = Query(0, description="Offset for pagination", ge=0),
    event_name: str | None = Query(None, description="Filter by event name"),
    user_id: str | None = Query(None, description="Filter by user ID"),
    sort_order: str = Query("desc", description="Sort order: asc or desc"),
    sort_field: str = Query(
        "timestamp", description="Field to sort by: timestamp, user_id, or event_name"
    ),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
) -> dict:
    """Get raw events data with optional filtering."""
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
            where_clauses.append("user_id LIKE ?")
            params.append(f"%{user_id}%")
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
        where_clauses.extend(filter_clauses)
        params.extend(filter_params)

    where_clause = ("WHERE " + " AND ".join(where_clauses)) if where_clauses else ""
    if sort_field not in SORTS:
        sort_field = "timestamp"
    direction = "ASC" if sort_order.lower() == "asc" else "DESC"

    count_query = f"SELECT COUNT(*) FROM events {where_clause}"
    total = db.execute(count_query, params)[0][0]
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


@router.get("/users/{user_id}/events")
def get_user_events(
    user_id: str,
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    limit: int = Query(100, description="Max events to return", ge=1, le=500),
    offset: int = Query(0, description="Offset for pagination", ge=0),
) -> dict:
    """Get the events of a user, the newest first."""
    query, events = _page_of_events(db, "WHERE user_id = ?", [user_id], limit, offset)
    return {
        "sql": query,
        "user_id": user_id,
        "limit": limit,
        "offset": offset,
        "data": events,
    }

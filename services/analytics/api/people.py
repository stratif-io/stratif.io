"""People API — user list endpoint."""

import json
from datetime import datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Query
from structlog.stdlib import BoundLogger

from services.analytics.core.auth import get_current_user
from services.analytics.services import get_analytics_db
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql

log: BoundLogger = structlog.get_logger(__name__)

router = APIRouter(
    prefix="/api", tags=["people"], dependencies=[Depends(get_current_user)]
)


@router.get("/users")
def list_users(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
    search: str | None = Query(None, description="Text that the user id contains"),
) -> dict:
    """List users with event count and first/last seen, the last seen first.

    ``total`` counts everyone who matches the dates, the filters and the search.
    """
    where_clauses, params = db.between(start_date, end_date)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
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

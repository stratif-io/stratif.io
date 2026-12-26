"""FastAPI dependency for the analytics database."""

from fastapi import HTTPException, Query
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from services.analytics.backends._utils import (
    _to_named_params,  # noqa: F401 (re-exported for callers)
)
from services.analytics.backends.deps import BackendRegistryDep
from services.analytics.product_db.deps import DBSession
from services.analytics.product_db.models import Connection
from services.analytics.services.analytics_db import (  # noqa: F401 (AnalyticsDatabase re-exported for callers)
    AnalyticsDatabase,
    open_analytics_db,
)
from services.analytics.threads import keep_only


async def get_analytics_db(
    session: DBSession,
    registry: BackendRegistryDep,
    connection_id: str | None = Query(None, description="Active connection ID"),
    people: str | None = Query(
        None,
        description="Only the people at the end of a thread, as JSON: "
        '{"from": "2026-11-01", "to": "2026-11-30", "filters": {"country": "FR"}, '
        '"thread": [{"did": "signup"}]}. See /api/thread for what a thread can have',
    ),
):
    """FastAPI dependency: yields the analytics DB for the active connection."""
    resolved_id = connection_id
    if not resolved_id:
        result = await session.execute(
            select(Connection).order_by(Connection.created_at.asc()).limit(1)
        )
        conn = result.scalar_one_or_none()
        if conn:
            resolved_id = conn.id
    if not resolved_id:
        raise HTTPException(
            status_code=503, detail="No analytics connection configured."
        )
    db = await open_analytics_db(resolved_id, session, registry)
    try:
        if people:
            await run_in_threadpool(keep_only, db, people)
        yield db
    finally:
        db.close()

"""FastAPI dependency for the analytics database."""

from fastapi import HTTPException, Query
from sqlalchemy import select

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


async def get_analytics_db(
    session: DBSession,
    registry: BackendRegistryDep,
    connection_id: str | None = Query(
        None,
        description="The connection that answers, by its id in /api/connections. "
        "Only needed when there are several",
    ),
):
    """FastAPI dependency: yields the analytics DB for the active connection."""
    connection_id = connection_id or await _the_only_one(session)
    db = await open_analytics_db(connection_id, session, registry)
    try:
        yield db
    finally:
        db.close()


async def _the_only_one(session: DBSession) -> str:
    """The connection that is meant when nobody says which one."""
    found = await session.execute(
        select(Connection.id, Connection.name).order_by(Connection.name)
    )
    connections = found.all()
    if not connections:
        raise HTTPException(503, "No analytics connection configured.")
    if len(connections) > 1:
        ids = ", ".join(f"{id} ({name})" for id, name in connections)
        raise HTTPException(400, f"Say which connection_id answers: {ids}")
    return connections[0].id

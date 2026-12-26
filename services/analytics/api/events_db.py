"""The events that a page is about: those of the connection, or of some people only."""

from typing import Annotated

from fastapi import Depends, Query

from services.analytics.services import get_analytics_db
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.threads import keep_only


def _about(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    people: str | None = Query(
        None,
        description="Only the people at the end of one or more threads, as JSON: "
        '[{"from": "2026-11-01", "to": "2026-11-30", "filters": {"country": "FR"}, '
        '"thread": [{"did": "signup"}]}]. See /api/thread for what a thread can have',
    ),
) -> AnalyticsDatabase:
    if people:
        keep_only(db, people)
    return db


EventsDb = Annotated[AnalyticsDatabase, Depends(_about)]

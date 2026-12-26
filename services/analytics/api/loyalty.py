"""How often people came, and who is still here."""

import json

from fastapi import APIRouter, Depends, Query

from services.analytics.analyses.loyalty import loyalty
from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user

router = APIRouter(
    prefix="/api", tags=["loyalty"], dependencies=[Depends(get_current_user)]
)


@router.get("/loyalty")
def get_loyalty(
    db: EventsDb,
    start_date: str | None = Query(None, description="First day (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="Last day (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of conditions"),
) -> dict:
    """On how many days people came, and since when they are away.

    `groups` counts everybody: those who came on `days` days or more, and less than the
    next group. They are `here` on the last day, `away` for less than `window` days, or
    `gone`. `crowd` has some of them, as `[person, days]`: 0 is the `first` day.
    """
    return loyalty(db, start_date, end_date, json.loads(filters or "{}"))

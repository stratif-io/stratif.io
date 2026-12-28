"""The story of a period: what happened, and when."""

import json

from fastapi import APIRouter, Depends, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user
from services.analytics.threads import tell

router = APIRouter(
    prefix="/api", tags=["story"], dependencies=[Depends(get_current_user)]
)


@router.get("/story")
def get_story(
    db: EventsDb,
    start_date: str | None = Query(None, description="First day (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="Last day (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of conditions"),
) -> dict:
    """The start, a rise that lasts, the record…, and what people do more or less.

    Each moment has the days of its people: give them to `/api/thread`, as
    `[{"from": …, "to": …}]`, to know what sets these people apart. `until` is the last
    week or month before a rise, or a fall, goes back; `null` when it never did. `change`
    is what more people do since these days, or fewer: `people` of the `of` who came.
    """
    return tell(db, start_date, end_date, json.loads(filters or "{}"))

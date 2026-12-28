"""Threads: from some people to a part of them, one click after the other."""

import json

from fastapi import APIRouter, Depends, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user
from services.analytics.threads import follow, read_stitches

router = APIRouter(
    prefix="/api", tags=["thread"], dependencies=[Depends(get_current_user)]
)


@router.get("/thread")
def get_thread(
    db: EventsDb,
    thread: str | None = Query(
        None,
        description="JSON list of stitches, each one keeps a part of the people: "
        '{"did": "signup"}, {"is": "country", "value": "FR"}, '
        '{"from": "2026-11-01", "to": "2026-11-30"}, {"stopped": true}, '
        '{"returned": true}, {"days": 7}, {"once": true}, or the people behind a '
        'number of an analysis: {"analysis": "lifecycle", "count": "New", '
        '"row": "2026-11-02", "unit": "week"}. With "not": true, it keeps the others',
    ),
    start_date: str | None = Query(None, description="First day (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="Last day (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of conditions"),
    look: str | None = Query(
        None, description="A property, to look only at it: `country`"
    ),
) -> dict:
    """The people at the end of a thread, and what sets them apart.

    Each row has the stitch to add to the thread to go on with its people.
    """
    stitches = read_stitches(thread)
    conditions = json.loads(filters or "{}")
    return follow(db, stitches, start_date, end_date, conditions, look)

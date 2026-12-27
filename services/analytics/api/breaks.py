"""What goes wrong, without a question."""

import json
from datetime import date

from fastapi import APIRouter, Depends, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.api.waiting import IsWaitedFor
from services.analytics.breaks import find_breaks
from services.analytics.core.auth import get_current_user
from services.analytics.services import query_cache

router = APIRouter(
    prefix="/api", tags=["breaks"], dependencies=[Depends(get_current_user)]
)

# It reads months of events, and only the days that are over: nothing changes today, but
# for a warehouse that receives yesterday during the day.
KEPT = 6 * 60 * 60  # seconds


@router.get("/breaks")
def get_breaks(
    db: EventsDb,
    is_waited_for: IsWaitedFor,
    end_date: str | None = Query(None, description="Last day (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of conditions"),
) -> dict:
    """The steps that people no longer end, and the people who no longer come.

    Up to three, the worst first, and nothing when nothing goes wrong. Each one lasts
    until the last day that is over, and `group` has the properties of those it touches:
    `{}` is everybody. `share` is how often the `start` is followed by the `end` within a
    day, in the `times` it was done `from` this day. `people` of a client or a country who
    `came` in some weeks are `gone` when nobody has seen them in the `away` ones: it does
    not look for them with `filters`, which hide a part of what people do. `elsewhere` is
    the same number for all the others, and `before` for the same people.
    """
    if db.people:
        # They were picked for what they did, or no longer do: it would be found again.
        return {"breaks": []}
    asked = "breaks", date.today(), end_date, filters
    found = query_cache.get(db.connection_id, *asked)
    if found is None:
        # The last search goes on when nobody waits for it any more: they come back, and it
        # is there. The one before stops, and so does one that reads a former setup.
        this = object()
        query_cache.set(db.connection_id, this, "breaks", ttl=KEPT)

        def is_last() -> bool:
            return query_cache.get(db.connection_id, "breaks") is this

        found, is_all = find_breaks(
            db,
            end_date,
            json.loads(filters or "{}"),
            lambda: is_waited_for() or is_last(),
        )
        if is_last():
            kept = KEPT if is_all else query_cache.TTL_SECONDS
            query_cache.set(db.connection_id, found, *asked, ttl=kept)
    return {"breaks": found}

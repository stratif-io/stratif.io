"""What goes wrong, without a question."""

import json
from datetime import date

from fastapi import APIRouter, Depends, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.api.waiting import IsWaitedFor
from services.analytics.breaks import NOTHING, Found, find_breaks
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
) -> Found:
    """What goes wrong without anybody asking, and one thing that goes better.

    Up to three `breaks`: the worst of each kind, then the others. Each one lasts until the
    last day that is over, and `group` has the properties of those it touches: `{}` is
    everybody. `elsewhere` is the same number for all the others, and `before` for the same
    people.

    - `step`: `share` is how often the `start` is followed by the `end` within a day, `from`
      this day.
    - `return`: `share` of the people who came for the first time `from` this day came again
      within a week.
    - `source`: so many `people` come from there each week on average, and not `before` any
      more. `also` has the values that stopped with it, and `gained` the one that has as many
      more people since then: `null` when nothing says where they come from.
    - `people`: those of a client or a country who `came` in some weeks are `gone` when
      nobody has seen them in the `away` ones.

    With `because`, nobody does it less: these people do it less than the others, and make a
    `part` of the tries instead of `part_before`. `better` is a step or a return that rises.
    `filters` hide a part of what people do: then nobody knows who is new, nor who left, and
    it only looks at the steps and at the sources.
    """
    if db.people:
        # They were picked for what they did, or no longer do: it would be found again.
        return NOTHING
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
    return found

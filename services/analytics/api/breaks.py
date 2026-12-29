"""What goes wrong, without a question."""

from datetime import date
from typing import Annotated, Literal, NotRequired, TypedDict

from fastapi import Depends
from pydantic import Field

from services.analytics.api.described import Days, DescribedRouter, Sql, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters
from services.analytics.api.waiting import IsWaitedFor
from services.analytics.breaks import NOTHING, Found, find_breaks
from services.analytics.core.auth import get_current_user
from services.analytics.services import query_cache
from services.analytics.services.validators import parse_filters

router = DescribedRouter(
    prefix="/api", tags=["Overview"], dependencies=[Depends(get_current_user)]
)

# It reads months of events, and only the days that are over: nothing changes today, but
# for a warehouse that receives yesterday during the day.
KEPT = 6 * 60 * 60  # seconds


@described
class More(TypedDict):
    group: dict[str, str]
    """What they have in common: `{"country": "US"}`."""
    people: int
    """How many tried."""
    part: float
    """Their part of all the tries, from 0 to 1."""
    part_before: float
    """The same, before."""
    share: float
    """How often they get to the end, from 0 to 1."""
    share_before: float | None
    """The same, before."""
    elsewhere: float
    """How often all the others do."""


@described
class Gained(TypedDict):
    value: str | None
    """Where they come from now."""
    people: int
    """How many more come from there each week."""


WeekStart = TypedDict(
    "WeekStart",
    {"from": Annotated[str, Field(description="Its first day, `2026-11-02`.")]},
)


@described
class Week(WeekStart):
    share: NotRequired[float | None]
    """How often they get to the end this week, from 0 to 1."""
    elsewhere: NotRequired[float | None]
    """The same, for all the others."""
    part: NotRequired[float | None]
    """The part of those who are more."""
    people: NotRequired[int]
    """How many came this week."""
    gained: NotRequired[int | None]
    """How many came from the place that has more people."""


@described
class Break(Days):
    kind: Literal["step", "return", "source", "people"]
    """An event that no longer follows another, new people who do not come again, a place
    where nobody comes from, or the people of a client who leave."""
    group: dict[str, str]
    """The properties of those it touches. `{}` is everybody."""
    people: float
    """How many tried, or came. For a `source`, how many it brings each week since."""
    sql: Sql
    weeks: list[Week]
    """The same numbers, week after week."""
    start: NotRequired[str]
    """`step`: the first event."""
    end: NotRequired[str]
    """`step`: the one that should follow it within a day."""
    share: NotRequired[float]
    """`step` and `return`: how often they get to the end since `from`, from 0 to 1."""
    before: NotRequired[float | None]
    """The same, before. For a `source`, how many it brought each week."""
    elsewhere: NotRequired[float | None]
    """All the others, at the same time."""
    because: NotRequired[More]
    """Nobody changed: these people do it less often than the others, and are more."""
    also: NotRequired[list[str]]
    """`source`: the other values that stopped with it."""
    gained: NotRequired[Gained | None]
    """`source`: the one that has as many more people since then."""
    came: NotRequired[Days]
    """`people`: the weeks when they came."""
    away: NotRequired[Days]
    """`people`: the weeks when nobody saw them."""
    gone: NotRequired[int]
    """`people`: how many are gone."""


@described
class Breaks(TypedDict):
    breaks: list[Break]
    """Up to three: the worst of each kind, then the others."""
    better: Break | None
    """One thing that goes better: a step, or a return, that rises."""


@router.get("/breaks", summary="What goes wrong", response_model=Breaks)
def get_breaks(
    db: EventsDb,
    is_waited_for: IsWaitedFor,
    end_date: EndDate = None,
    filters: Filters = None,
) -> Found:
    """What goes wrong without anybody asking, and one thing that goes better.

    It looks at the days that are over, and compares people with the others and with what
    they did before:

    - `step`: an event is less often followed by another one within a day.
    - `return`: new people come again less often within a week.
    - `source`: people no longer come from a place.
    - `people`: those of a client, or of a country, are gone.

    With `filters`, nobody knows who is new, nor who left: it only looks at the steps and
    at the sources. With `people`, it looks for nothing: they were picked for what they did,
    or no longer do. The first answer of a day can take a minute on a large database.
    """
    if db.people:
        # What they were picked for would be found again.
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
            parse_filters(filters),
            lambda: is_waited_for() or is_last(),
        )
        if is_last():
            kept = KEPT if is_all else query_cache.TTL_SECONDS
            query_cache.set(db.connection_id, found, *asked, ttl=kept)
    return found

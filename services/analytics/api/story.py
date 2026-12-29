"""The story of a period: what happened, and when."""

from typing import Annotated, Literal, NotRequired, TypedDict

from fastapi import Depends
from pydantic import Field

from services.analytics.api.described import Days, DescribedRouter, Queries, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import parse_filters
from services.analytics.threads import tell

router = DescribedRouter(
    prefix="/api", tags=["Overview"], dependencies=[Depends(get_current_user)]
)


@described
class CountedDays(Days):
    people: Annotated[int, Field(description="How many came in these days.")]


@described
class ToldDay(CountedDays):
    is_record: NotRequired[bool]
    """No other day had as many people."""
    usual: NotRequired[int]
    """How many come on the same day of the other weeks."""


@described
class Moment(Days):
    kind: Literal[
        "start", "rise", "fall", "record", "now", "quiet", "steady", "climb", "slide"
    ]
    """`start`, `rise`, `fall`, `record` and `now` are one unit. The others last."""
    people: NotRequired[int]
    """How many came, each of them once."""
    each: NotRequired[int]
    """How many came in each unit of a `quiet` or `steady` time, on average."""
    first: NotRequired[CountedDays]
    """The first unit of a `climb` or a `slide`."""
    last: NotRequired[CountedDays]
    """Its last unit."""
    before: NotRequired[CountedDays]
    """The unit to compare it with."""
    until: NotRequired[Days | None]
    """The last unit before it goes back. `null` when it never did."""
    first_day: NotRequired[str]
    """The day of the first event."""
    is_record: NotRequired[bool]
    """No other unit had as many people."""
    day: NotRequired[ToldDay]
    """The day that made most of it, or that is far above the others."""
    empty_day: NotRequired[ToldDay]
    """A day that is far below the others."""


@described
class Done(TypedDict):
    people: int
    """How many did it."""
    of: int
    """How many came."""


@described
class Habit(Days):
    event: str
    """What people do more, or less."""
    is_new: bool
    """Nobody did it before."""
    by_others: bool
    """More people came, or fewer, and about as many did it."""
    people: int
    """How many did it in these days."""
    of: int
    """How many came in these days."""
    before: Done
    """The same numbers, before these days."""


@described
class Story(TypedDict):
    unit: Literal["day", "week", "month"]
    """The parts that the period is cut in."""
    days: Days | None
    """The days that it tells: those of the period, from the first event and until today at
    most."""
    people: int
    """How many came, each of them once."""
    moments: list[Moment]
    """What happened, the oldest first."""
    change: Habit | None
    """What people do more, or less, since some days."""
    sql: NotRequired[Queries]


@router.get("/story", summary="The story of a period", response_model=Story)
def get_story(
    db: EventsDb,
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> dict:
    """The start, a rise that lasts, the record, and what people do more or less.

    Give the days of a moment to `/api/thread`, as `[{"from": …, "to": …}]`, to know what
    sets its people apart.
    """
    return tell(db, start_date, end_date, parse_filters(filters))

"""How often people came, and who is still here."""

from typing import NotRequired, TypedDict

from fastapi import Depends

from services.analytics.analyses.loyalty import loyalty
from services.analytics.api.described import DescribedRouter, Queries, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import parse_filters

router = DescribedRouter(
    prefix="/api", tags=["Retention"], dependencies=[Depends(get_current_user)]
)


@described
class LoyalGroup(TypedDict):
    days: int
    """They came on this many days or more, and on less than the next group."""
    here: int
    """Those who came on the last day."""
    away: int
    """Those who did not, since less than `window` days."""
    gone: int
    """Those who have been away for longer."""


@described
class Loyalty(TypedDict):
    first: NotRequired[str]
    """The first day that counts. There is none when nobody came."""
    last: NotRequired[str]
    """The last day that counts."""
    window: int
    """After this many days without coming, somebody is gone."""
    people: int
    """How many came, each of them once."""
    groups: list[LoyalGroup]
    """Everybody, by how often they came."""
    crowd: list[tuple[str, list[int]]]
    """Some of them: a person, and the days when they came. 0 is the `first` one."""
    sql: NotRequired[Queries]


@router.get("/loyalty", summary="How often people came", response_model=Loyalty)
def get_loyalty(
    db: EventsDb,
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> dict:
    """On how many days people came, and since when they are away."""
    return loyalty(db, start_date, end_date, parse_filters(filters))

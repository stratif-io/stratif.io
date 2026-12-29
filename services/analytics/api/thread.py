"""Threads: from some people to a part of them, one click after the other."""

from typing import Any, Literal, NotRequired, TypedDict

from fastapi import Depends, Query

from services.analytics.api.described import DescribedRouter, Sql, described
from services.analytics.api.events_db import (
    PROPERTY,
    EndDate,
    EventsDb,
    Filters,
    StartDate,
)
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import parse_filters
from services.analytics.threads import follow, read_stitches

router = DescribedRouter(
    prefix="/api", tags=["People"], dependencies=[Depends(get_current_user)]
)


@described
class Row(TypedDict):
    stitch: dict[str, Any]
    """Add it to the thread to go on with the people of this row."""
    people: int
    """How many they are."""
    others: int | None
    """How many of the people to compare with. `null` when they cannot be compared."""
    stands_out: bool
    """The row to look at: it is much more often true of these people than of the others,
    or simply of most of them when there is nobody to compare them with."""


@described
class Look(TypedDict):
    kind: Literal["events", "next", "property", "time", "returned"]
    """What it looks at: what people did, or did next, a property, when they came."""
    property: NotRequired[str]
    """The name of the property."""
    values: int
    """How many rows there are. The most common ones are here."""
    rows: list[Row]
    """The parts of these people."""
    first: bool
    """It answers the question that the last stitch asks."""
    lead: float
    """How far apart the row that stands out sets these people. 0 without one."""


@described
class Line(TypedDict):
    people: int
    """How many are at the end of the thread."""
    others: int
    """How many they are compared with."""
    split: dict[str, Any] | None
    """The stitch that separates them from the others."""
    looks: list[Look]
    """What can be said of them, one way after the other."""
    sql: Sql


@router.get(
    "/thread", summary="Some people, and what sets them apart", response_model=Line
)
def get_thread(
    db: EventsDb,
    thread: str | None = Query(
        None,
        description="A JSON list of stitches. Each one keeps a part of the people",
        examples=['[{"did": "signup"}]'],
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
    look: str | None = Query(
        None,
        description="A property, to look only at this one",
        json_schema_extra=PROPERTY,
    ),
) -> dict:
    """How many people are at the end of a thread, and what sets them apart.

    A thread starts with everybody, and each of its stitches keeps a part of the people:

    - `{"did": "signup"}`: they did it, after what the thread already has.
    - `{"is": "country", "value": "FR"}`: one of their events says so.
    - `{"from": "2026-11-01", "to": "2026-11-30"}`: they came in these days.
    - `{"stopped": true}`: they did nothing after that.
    - `{"returned": true}`: they came on another day. `{"days": 7}`: on seven days or more.
    - `{"once": true}`: they did a single thing.
    - `{"analysis": "lifecycle", "count": "New", "row": "2026-11-02", "unit": "week"}`:
      they are behind this number of an analysis.

    With `"not": true`, a stitch keeps the others. Each row of the answer has the stitch
    that goes on with its people.
    """
    stitches = read_stitches(thread)
    conditions = parse_filters(filters)
    return follow(db, stitches, start_date, end_date, conditions, look)

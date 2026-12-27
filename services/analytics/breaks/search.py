"""What goes wrong: the numbers of some people that fall, while the others do not move.

Nobody has to say what to look at. The properties that make groups of people and the
steps that follow each other are read in the events. A break is told when it lasts until
now, when chance cannot make it, and when it is nobody's habit.
"""

from collections.abc import Callable, Iterable, Iterator, Mapping
from datetime import date
from time import monotonic

from fastapi import HTTPException

from services.analytics.analyses.asked import Asked
from services.analytics.breaks.broken import broken_steps
from services.analytics.breaks.counts import count_people, count_times
from services.analytics.breaks.falls import BEFORE
from services.analytics.breaks.groups import groups_of
from services.analytics.breaks.leaving import who_leaves
from services.analytics.breaks.steps import steps_of
from services.analytics.breaks.weeks import Weeks
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import parse_date

MOST = 3  # breaks: this is what to look at first, not a list
# Seconds, after which no query starts: a very large warehouse has other things to do.
LONGEST = 60


def find_breaks(
    db: AnalyticsDatabase,
    end_date: str | None,
    filters: Mapping[str, str | None],
    is_wanted: Callable[[], bool],
) -> tuple[list[dict], bool]:
    """The breaks that somebody could see at the end of a period, the worst first.

    And whether it had the time to look everywhere.
    """
    asked = Asked(db, {}, None, end_date, filters)
    end = parse_date(end_date)
    weeks = Weeks.of(asked, date.fromisoformat(end[:10]) if end else None)
    if not weeks or weeks.count <= BEFORE:
        return [], True
    until = monotonic() + LONGEST
    # With a condition, it does not see all that people do: it cannot say that they left.
    candidates = _search(asked, weeks, sees_all=not any(filters.values()))
    return first_ones(candidates, lambda: monotonic() < until and is_wanted())


def first_ones(
    candidates: Iterable[dict | None], goes_on: Callable[[], bool]
) -> tuple[list[dict], bool]:
    """The breaks to tell, or those that are known when it has to stop."""
    found: list[dict] = []
    try:
        for one in candidates:
            if one:
                found.append(one)
            if len(found) == MOST:
                break
            if not goes_on():
                return found, False
    except HTTPException:
        if not found:
            raise
        return found, False
    return found, True


def _search(asked: Asked, weeks: Weeks, sees_all: bool) -> Iterator[dict | None]:
    """Each break when it is found. ``None`` is another place where one can stop."""
    properties = groups_of(asked, weeks)
    yield None
    people = count_people(asked, weeks, properties)
    yield None
    if not any(people[None]):
        return
    if steps := steps_of(asked, weeks, people[None]):
        yield None
        events = sorted({event for step in steps for event in (step.start, step.end)})
        counts = count_times(asked, weeks, properties, events)
        yield None
        yield from broken_steps(asked, weeks, properties, steps, counts)
    if sees_all:
        yield from who_leaves(asked, weeks, people)

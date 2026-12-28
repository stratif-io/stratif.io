"""What goes wrong: the numbers of some people that fall, while the others do not move.

Nobody has to say what to look at. The properties that make groups of people and the
steps that follow each other are read in the events. A break is told when it lasts until
now, when chance cannot make it, and when it is nobody's habit.
"""

from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from datetime import date
from functools import cache
from time import monotonic
from typing import TypedDict

from fastapi import HTTPException

from services.analytics.analyses.asked import Asked
from services.analytics.breaks.arrivals import (
    Arrival,
    count_arrivals,
    weeks_of_arrivals,
)
from services.analytics.breaks.broken import broken_steps, has_same_cause
from services.analytics.breaks.checks import Check, Look
from services.analytics.breaks.counts import count_people, count_times
from services.analytics.breaks.everybody import better_steps
from services.analytics.breaks.falls import BEFORE
from services.analytics.breaks.groups import groups_of
from services.analytics.breaks.leaving import who_leaves
from services.analytics.breaks.sources import sources_of, who_stops
from services.analytics.breaks.steps import Step, steps_of
from services.analytics.breaks.weeks import DAY, Weeks
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import parse_date

MOST = 3  # breaks: this is what to look at first, not a list
# Seconds, after which no query starts: a very large warehouse has other things to do.
LONGEST = 60


class Found(TypedDict):
    """The breaks, the worst first, and what goes better when there is room for it."""

    breaks: list[dict]
    better: dict | None


NOTHING = Found(breaks=[], better=None)


def find_breaks(
    db: AnalyticsDatabase,
    end_date: str | None,
    filters: Mapping[str, str | None],
    is_wanted: Callable[[], bool],
) -> tuple[Found, bool]:
    """What somebody could see at the end of a period, and whether it looked everywhere."""
    asked = Asked(db, {}, None, end_date, filters)
    known = asked.known_days()
    if not known:
        return NOTHING, True
    oldest, newest = known
    end = parse_date(end_date)
    # Nobody knows whether the last day is whole.
    last = min(newest - DAY, date.today() - DAY, _day(end) if end else date.max)
    weeks = Weeks.between(oldest, last)
    if weeks.count <= BEFORE:
        return NOTHING, True
    until = monotonic() + LONGEST

    def goes_on() -> bool:
        return monotonic() < until and is_wanted()

    # With a condition, it does not see all that people do: it cannot say who is new, nor
    # who left.
    search = Search(asked, weeks, sees_all=not any(filters.values()))
    return what_to_tell(search.breaks(), search.better(), goes_on)


def what_to_tell(
    breaks: Iterable[dict | None],
    better: Iterable[dict | None],
    goes_on: Callable[[], bool],
) -> tuple[Found, bool]:
    """What goes wrong, then one thing that goes better, when there is room for it."""
    wrong, is_all = what_is_found(breaks, goes_on)
    told, good = to_tell(wrong), []
    if is_all and len(told) < MOST:
        good, is_all = what_is_found(better, goes_on, most=1)
    return Found(breaks=told, better=good[0] if good else None), is_all


def what_is_found(
    candidates: Iterable[dict | None],
    goes_on: Callable[[], bool],
    most: int | None = None,
) -> tuple[list[dict], bool]:
    """Everything there is, or what is known of it when the search has to stop."""
    found: list[dict] = []
    try:
        for one in candidates:
            if one and not any(has_same_cause(one, other) for other in found):
                found.append(one)
            if len(found) == most:
                break
            if not goes_on():
                return found, False
    except HTTPException:
        if not found:
            raise
        return found, False
    return found, True


def to_tell(found: Sequence[dict]) -> list[dict]:
    """The first one of each kind, then the others."""
    firsts = {one["kind"]: one for one in reversed(found)}
    others = [one for one in found if one is not firsts[one["kind"]]]
    return [*sorted(firsts.values(), key=found.index), *others][:MOST]


def _day(moment: str) -> date:
    return date.fromisoformat(moment[:10])


class Search:
    """Each thing when it is found. ``None`` is another place where one can stop."""

    def __init__(self, asked: Asked, weeks: Weeks, *, sees_all: bool):
        self.asked, self.weeks, self.sees_all = asked, weeks, sees_all
        self._looks: list[Look] = []

    def breaks(self) -> Iterator[dict | None]:
        asked, weeks = self.asked, self.weeks
        groups, names = groups_of(asked, weeks)
        yield None
        # Where people come from does not always say who they are.
        sources = [name for name in sources_of(asked) if name in names]
        more = [name for name in sources if name not in groups]
        people = count_people(asked, weeks, [*groups, *more])
        yield None
        if not any(people[None]):
            return

        def check(weeks: Weeks) -> Callable[[Step], Check]:
            return cache(lambda step: Check(asked, weeks, step, names, groups))

        if steps := steps_of(asked, weeks, people[None]):
            yield None
            events = sorted(
                {event for step in steps for event in (step.start, step.end)}
            )
            counts = count_times(asked, weeks, groups, events)
            yield None
            yield from self._look(Look(counts, steps, check(weeks)))
        yield from who_stops(asked, weeks, sources, people)
        if not self.sees_all:
            return
        yield None
        new = weeks_of_arrivals(asked, weeks.last)
        yield None
        if new.count > BEFORE:
            counts = count_arrivals(asked, new, groups)
            yield None
            yield from self._look(Look(counts, [Arrival()], check(new)))
        those = {
            group: number
            for group, number in people.items()
            if not group or group[0] in groups
        }
        yield from who_leaves(asked, weeks, those)

    def _look(self, look: Look) -> Iterator[dict | None]:
        self._looks.append(look)
        return broken_steps(look)

    def better(self) -> Iterator[dict | None]:
        """What people do more, where the ``breaks`` were looked for."""
        for look in self._looks:
            yield from better_steps(look)

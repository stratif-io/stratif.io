"""A step that people no longer end: all of them, or only some."""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from services.analytics.analyses.asked import Asked
from services.analytics.breaks.checks import ENOUGH, Check, Side
from services.analytics.breaks.counts import Counts, Group
from services.analytics.breaks.falls import (
    BEFORE,
    CERTAIN,
    TRIES,
    Days,
    Fall,
    day_of_fall,
    fall_of,
    is_over,
)
from services.analytics.breaks.steps import Step
from services.analytics.breaks.weeks import WEEK, Weeks

CHECKED = 4  # steps, those that fall the most first
# People who tried since then: a few of them prove nothing.
PEOPLE = 10
# They end at most this share of what they did, and of what the others do.
LESS = 0.75
# A fall is the one of a group when it has this part of what everybody loses, and when it
# falls this many times more than the others.
PART, TIMES = 1 / 3, 2
# Properties at most, to say who they are: on Android, with the version 5.2.
WHO = 3
# A version is new when it came at most this long before the break.
NEW = timedelta(days=14)
# When this part of the people who try since then had tried before, they say whether
# anything changed. The others can be another public.
REGULAR = 1 / 4
# One cause makes several steps fall, at most this long after each other.
TOGETHER = timedelta(days=2)


@dataclass(frozen=True)
class Fallen:
    """A step that falls, and those to look at."""

    step: Step
    groups: list[Group]
    strength: float


def broken_steps(
    asked: Asked,
    weeks: Weeks,
    properties: Sequence[str],
    steps: Sequence[Step],
    counts: Counts,
) -> Iterator[dict | None]:
    """The worst first, or ``None`` for each one that is not true after all."""
    fallen = [one for step in steps if (one := who_falls(counts, step))]
    fallen.sort(key=lambda one: one.strength, reverse=True)
    told: list[dict] = []
    for one in fallen[:CHECKED]:
        check = Check(asked, weeks, one.step, properties)
        checked = (_checked(check, counts, group) for group in one.groups)
        found = next(filter(None, checked), None)
        if found and not any(has_same_cause(found, other) for other in told):
            told.append(found)
            yield found
        else:
            yield None


def who_falls(counts: Counts, step: Step) -> Fallen | None:
    """The group that falls the most next to the others, and everybody.

    Everybody comes first when no group explains the fall. The other one can still be the
    one that is true, once its exact numbers are known.
    """
    falls: dict[Group, Fall] = {}
    for group in counts.times:
        started, ended = counts.of(group, step.start), counts.of(group, step.end)
        usual = _others(counts, group, step) if group else [1.0] * counts.weeks
        if fall := fall_of(started, ended, usual, less=LESS):
            falls[group] = fall
    if not falls:
        return None
    # Everybody has nobody to be compared with: their strength is not the same one.
    strongest = max(falls, key=lambda group: (group is not None, falls[group].strength))
    groups = [group for group in (strongest, None) if group in falls]
    if None in falls and is_everywhere(counts, step, falls[None].week):
        groups.reverse()
    strength = max(fall.strength for fall in falls.values())
    return Fallen(step, list(dict.fromkeys(groups)), strength)


def _others(counts: Counts, group: Group, step: Step) -> list[float]:
    """The share that the others end, each week."""
    started, ended = counts.others(group, step.start), counts.others(group, step.end)
    return [
        done / tries if tries >= TRIES else 0
        for tries, done in zip(started, ended, strict=True)
    ]


def is_everywhere(counts: Counts, step: Step, week: int) -> bool:
    """Whether everybody ends it less since this week, whatever the group."""

    def loss(started: Sequence[int], ended: Sequence[int]) -> tuple[float, float]:
        """How many would have ended it, as before, and how many of them do not."""
        before = sum(started[:week])
        share = sum(ended[:week]) / before if before >= ENOUGH else usual
        expected = share * sum(started[week:])
        return expected, expected - sum(ended[week:])

    started, ended = counts.of(None, step.start), counts.of(None, step.end)
    usual = sum(ended[:week]) / sum(started[:week])
    _, lost_by_all = loss(started, ended)
    for group in filter(None, counts.times):
        expected, lost = loss(counts.of(group, step.start), counts.of(group, step.end))
        rest, lost_by_rest = loss(
            counts.others(group, step.start), counts.others(group, step.end)
        )
        # Those who never ended it cannot end it less.
        if lost <= 0 or lost < PART * lost_by_all or rest < ENOUGH:
            continue
        if lost / expected >= TIMES * lost_by_rest / rest:
            return False
    return True


def _checked(check: Check, counts: Counts, group: Group) -> dict | None:
    """The break with its exact numbers, or nothing when they do not say the same."""
    who = dict([group]) if group else {}
    here, others = check.each_day(who)
    since = day_of_fall(here, less=LESS)
    if not since or is_over(here, since, less=LESS):
        return None
    sides = check.sides(who, since)
    usual = usual_share(sides)
    if not usual:
        return None
    is_rarer = is_ended_less(here, others, since, check.last)
    while len(who) < WHO and (more := check.holder(who, since, usual)):
        who |= more
        here, others = check.each_day(who)
        since = since_when(here, since)
        sides = check.sides(who, since)
        # What is said of more people can be false of these ones: they never ended it.
        if not usual_share(sides):
            return None
    now = sides[True, True]
    if is_another_public(now, is_rarer=is_rarer):
        return None
    if not who and not is_everywhere(counts, check.step, check.weeks.of_day(since)):
        return None
    return {
        "kind": "step",
        "start": check.step.start,
        "end": check.step.end,
        "group": who,
        "from": str(since),
        "to": str(check.last),
        "people": now.people,
        "times": now.started,
        "share": now.share,
        "elsewhere": _share(sides.get((False, True))),
        "before": _share(sides.get((True, False))),
        "weeks": [
            {"from": str(start), "share": share, "elsewhere": elsewhere}
            for start, share, elsewhere in zip(
                check.weeks.starts,
                each_week(here, check.weeks, since),
                each_week(others, check.weeks, since),
                strict=True,
            )
        ],
        "sql": check.sql,
    }


def usual_share(sides: Mapping[tuple[bool, bool], Side]) -> float | None:
    """The share that these people should end, when they really end less.

    Usual is what they did before, and what the others do since. Both have to say it.
    """
    now, before, others = (
        sides.get(side) for side in ((True, True), (True, False), (False, True))
    )
    usual = [side for side in (before, others) if side and side.started >= ENOUGH]
    if not now or now.people < PEOPLE or not usual:
        return None
    is_broken = all(
        now.share <= LESS * side.share and now.under(side) >= CERTAIN for side in usual
    )
    return usual[0].share if is_broken else None


def is_another_public(now: Side, *, is_rarer: bool) -> bool:
    """Whether new people came, who end it less often, while nobody changed.

    Those who had already tried say it best: each one still ends it as before. When they
    are few, the number of ends says it: a campaign takes none away.
    """
    known = now.regulars
    if known.people >= max(PEOPLE, REGULAR * now.people):
        return known.now > LESS * known.before
    return not is_rarer


def is_ended_less(here: Days, others: Days, since: date, last: date) -> bool:
    """Whether they end it fewer times than in the weeks before.

    When others do it too, what moves for everybody is not about them: a sale, a holiday.
    """
    first = since - BEFORE * WEEK

    def ends(days: Days) -> tuple[int, int]:
        """In these weeks, and since then."""
        before = sum(done for day, (_, done) in days.items() if first <= day < since)
        return before, sum(done for day, (_, done) in days.items() if day >= since)

    before, now = ends(here)
    others_before, others_now = ends(others)
    long = (last - since).days + 1
    is_known = others_before >= ENOUGH
    grown = others_now / others_before if is_known else long / (since - first).days
    return now <= LESS * grown * before


def since_when(days: Days, until: date) -> date:
    """When it starts for a smaller group: a new version has no before."""
    first = min(days)
    return day_of_fall(days, less=LESS) or (first if first >= until - NEW else until)


def has_same_cause(one: dict, other: dict) -> bool:
    """Whether the same people stop ending two steps on the same days."""
    apart = date.fromisoformat(one["from"]) - date.fromisoformat(other["from"])
    groups = one["group"].items(), other["group"].items()
    is_part = groups[0] <= groups[1] or groups[1] <= groups[0]
    return is_part and abs(apart) <= TOGETHER


def _share(side: Side | None) -> float | None:
    return side.share if side and side.started >= ENOUGH else None


def each_week(days: Days, weeks: Weeks, since: date) -> list[float | None]:
    """What is ended of what starts, week after week.

    A few tries say nothing: they are read with those of the nearest weeks, on the same
    side of the break. The week of the break only has the days that follow it.
    """
    broken = weeks.of_day(since)
    tries = [[0, 0] for _ in range(weeks.count)]
    for day, counts in days.items():
        week = weeks.of_day(day)
        if day >= since or week < broken:
            for at, number in enumerate(counts):
                tries[week][at] += number

    def share(week: int) -> float | None:
        side = range(broken, weeks.count) if week >= broken else range(broken)
        started = ended = 0
        for near in sorted(side, key=lambda other: abs(other - week)):
            if started < ENOUGH:
                started, ended = started + tries[near][0], ended + tries[near][1]
        return ended / started if tries[week][0] else None

    return [share(week) for week in range(weeks.count)]

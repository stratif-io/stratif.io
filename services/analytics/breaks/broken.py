"""A step that people no longer end: all of them, or only some."""

from collections import defaultdict
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from datetime import date, timedelta

from services.analytics.breaks.checks import (
    ENOUGH,
    REGULAR,
    SURE,
    Check,
    Look,
    Part,
    Side,
    Tries,
    growth_of,
    has_habits,
    is_new_name,
)
from services.analytics.breaks.counts import Counts, Group
from services.analytics.breaks.everybody import lower_steps, others_come
from services.analytics.breaks.falls import (
    CERTAIN,
    TRIES,
    Days,
    Move,
    day_of_fall,
    fall_of,
    is_over,
)
from services.analytics.breaks.steps import Step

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
# One cause makes several steps fall, at most this long after each other. The day when
# others come is less exact, and so is the one when people leave.
TOGETHER, NEARLY = timedelta(days=2), timedelta(days=7)


@dataclass(frozen=True)
class Fallen:
    """A step that falls, and those to look at."""

    step: Step
    groups: list[Group]
    strength: float


def broken_steps(look: Look) -> Iterator[dict | None]:
    """The worst first, or ``None`` for each one that is not true after all.

    Then those that everybody ends a bit less because others come.
    """
    counts = look.counts
    fallen = [one for step in look.steps if (one := who_falls(counts, step))]
    fallen.sort(key=lambda one: one.strength, reverse=True)
    rest = list(look.steps)
    for one in fallen[:CHECKED]:
        check = look.check(one.step)
        checked = (_checked(check, counts, group) for group in one.groups)
        found = next(filter(None, checked), None)
        if found:
            rest.remove(one.step)
            # When everybody ends it less, who they are now can say why.
            found = found if found["group"] else others_come(check) or found
        yield found
    yield from lower_steps(look, rest)


def who_falls(counts: Counts, step: Step) -> Fallen | None:
    """The group that falls the most next to the others, and everybody.

    Everybody comes first when no group explains the fall. The other one can still be the
    one that is true, once its exact numbers are known.
    """
    falls: dict[Group, Move] = {}
    for group in counts.times:
        started, ended = counts.of(group, step.start), counts.of(group, step.end)
        usual = _others(counts, group, step) if group else [1.0] * counts.weeks
        if fall := fall_of(started, ended, usual, less=LESS):
            falls[group] = fall
    if not falls:
        return None

    def rank(group: Group) -> tuple:
        """Everybody has nobody to be compared with: their strength is not the same one."""
        return group is not None, falls[group].strength, group or ()

    strongest = max(falls, key=rank)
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

    def part_of(group: Group) -> Part:
        started, ended = counts.of(group, step.start), counts.of(group, step.end)
        before, since = slice(week), slice(week, None)
        return Part(
            Tries(sum(started[before]), sum(ended[before])),
            Tries(sum(started[since]), sum(ended[since])),
        )

    def loss(part: Part) -> tuple[float, float]:
        """How many would have ended it, as before, and how many of them do not."""
        usual = part if has_habits(part, everybody) else everybody
        expected = usual.before.share * part.since.started
        return expected, expected - part.since.ended

    everybody = part_of(None)
    groups = {group: part_of(group) for group in counts.times if group}
    named: dict[str, Part] = defaultdict(Part)
    for (name, _), part in groups.items():
        named[name] += part
    _, lost_by_all = loss(everybody)
    for (name, _), part in groups.items():
        others = everybody - part
        expected, lost = loss(part)
        rest, lost_by_rest = loss(others)
        # Those who never ended it cannot end it less.
        if lost <= 0 or lost < PART * lost_by_all or rest < ENOUGH:
            continue
        if is_new_name(others, everybody - named[name]):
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
    is_rarer = is_ended_less(here, others, since, check.last)
    sides = check.sides(who, since)
    while (
        (usual := usual_share(sides))
        and len(who) < WHO
        and (more := check.holder(who, since, usual))
    ):
        who |= more
        here, others = check.each_day(who)
        since = since_when(here, since)
        sides = check.sides(who, since)
    # What is said of more people can be false of these ones: they never ended it.
    if not usual:
        return None
    now = sides[True, True]
    if is_another_public(now, is_rarer=is_rarer):
        return None
    if not who and not is_everywhere(counts, check.step, check.weeks.of_day(since)):
        return None
    return {
        **check.said(who, since, now),
        "elsewhere": _share(sides.get((False, True))),
        "before": _share(sides.get((True, False))),
        "weeks": check.by_week(since, share=here, elsewhere=others),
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
    """Whether they end it fewer times than expected, and not by chance."""
    times, surely = growth_of(here, others, since, last)
    return times <= LESS and surely <= -SURE


def since_when(days: Days, until: date) -> date:
    """When it starts for a smaller group: a new version has no before."""
    first = min(days)
    return day_of_fall(days, less=LESS) or (first if first >= until - NEW else until)


def has_same_cause(one: dict, other: dict) -> bool:
    """Whether two things come from the same people, on the same days."""
    kinds = {one["kind"], other["kind"]}
    if len(kinds) > 1 and "people" in kinds and "source" not in kinds:
        # What is broken for some people is not that they leave.
        return False
    is_exact = kinds == {"step"} and "because" not in {*one, *other}
    apart = date.fromisoformat(one["from"]) - date.fromisoformat(other["from"])
    is_near = abs(apart) <= (TOGETHER if is_exact else NEARLY)
    return is_near and any(
        who.items() <= them.items() or them.items() <= who.items()
        for who in _those(one)
        for them in _those(other)
    )


def _those(told: dict) -> list[dict[str, str]]:
    """The people of whom it is told, and those of the places that stop with theirs."""
    group = told.get("because", told)["group"]
    also = told.get("also", [])
    return [group, *({name: value} for name in group for value in also)]


def _share(side: Side | None) -> float | None:
    return side.share if side and side.started >= ENOUGH else None

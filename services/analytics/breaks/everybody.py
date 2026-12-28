"""What everybody ends less because others come, and what everybody ends more."""

from collections.abc import Iterator, Sequence
from datetime import date

from services.analytics.breaks.checks import (
    REGULAR,
    SURE,
    Check,
    Look,
    Side,
    growth_of,
)
from services.analytics.breaks.counts import Counts
from services.analytics.breaks.falls import (
    BEFORE,
    CERTAIN,
    Days,
    day_of_fall,
    day_of_rise,
    fall_of,
    is_over,
    rise_of,
)
from services.analytics.breaks.publics import who_comes_more
from services.analytics.breaks.steps import Step
from services.analytics.breaks.weeks import DAY, WEEK

CHECKED = 4  # steps, those with the rarest end first
# When others come, nobody does less than before: everybody together ends at most this
# share of what they did.
A_BIT_LESS = 0.9
# Of these others since then: a few of them prove nothing.
PEOPLE = 10
# They already did this share of what they do now: else, it is a new thing to do.
ALREADY = 1 / 2
# After so many weeks, what goes better is no longer news.
NEWS = 12


def lower_steps(look: Look, steps: Sequence[Step]) -> Iterator[dict | None]:
    """Those that everybody ends less because others come."""
    counts = look.counts
    always = [1.0] * counts.weeks
    lower = [
        step
        for step in steps
        if fall_of(*_everybody(counts, step), always, less=A_BIT_LESS)
    ]
    for step in _rarest(counts, lower):
        yield others_come(look.check(step))


def better_steps(look: Look) -> Iterator[dict | None]:
    """Those that everybody ends more."""
    counts = look.counts
    higher = [
        step
        for step in look.steps
        if rise_of(*_everybody(counts, step), less=A_BIT_LESS)
    ]
    for step in _rarest(counts, higher):
        yield goes_better(look.check(step))


def _everybody(counts: Counts, step: Step) -> tuple[Sequence[int], Sequence[int]]:
    return counts.of(None, step.start), counts.of(None, step.end)


def _rarest(counts: Counts, steps: Sequence[Step]) -> list[Step]:
    """An order matters more than a page."""
    return sorted(steps, key=lambda step: sum(counts.of(None, step.end)))[:CHECKED]


def others_come(check: Check) -> dict | None:
    """Everybody ends it less, and nobody does: those who seldom end it are more."""
    here, _ = check.each_day({})
    since = day_of_fall(here, less=A_BIT_LESS) if here else None
    if not since or is_over(here, since, less=A_BIT_LESS):
        return None
    # A few days can be a week-end.
    if check.last - since + DAY < WEEK:
        return None
    since, because = _why(check, here, since)
    return _told(check, here, since, because) if because else None


def goes_better(check: Check) -> dict | None:
    """Everybody ends it more, for weeks: the same people, or because others come."""
    here, _ = check.each_day({})
    since = day_of_rise(here, less=A_BIT_LESS) if here else None
    if (
        not since
        or not is_news(since, check.last)
        or is_over(here, since, less=A_BIT_LESS, up=True)
        or not is_ended_more(here, since)
    ):
        return None
    since, because = _why(check, here, since, up=True)
    sides = check.sides({}, since)
    now, before = sides[True, True], sides[True, False]
    if not is_more_often(now, before, others_come=bool(because)):
        return None
    return _told(check, here, since, because)


def is_news(since: date, last: date) -> bool:
    """Whether it has lasted for some weeks, and not for months."""
    return BEFORE * WEEK <= last - since + DAY <= NEWS * WEEK


def is_more_often(now: Side, before: Side, *, others_come: bool) -> bool:
    """Whether people really end it more, and did not only start to do it."""
    if (
        now.people < PEOPLE
        or before.share < ALREADY * now.share
        or before.under(now) < CERTAIN
    ):
        return False
    known = now.regulars
    if others_come or known.people < max(PEOPLE, REGULAR * now.people):
        return True
    return known.before <= A_BIT_LESS * known.now


def is_ended_more(days: Days, since: date) -> bool:
    """Whether they end it more times than in the weeks before, and not by chance.

    They only seem to when those who seldom end it go away, or when what starts it is no
    longer sent twice.
    """
    times, surely = growth_of(days, {}, since, max(days))
    return A_BIT_LESS * times >= 1 and surely >= SURE


def _why(
    check: Check, here: Days, since: date, *, up: bool = False
) -> tuple[date, dict | None]:
    """Those who explain it, since the day when they start to be more.

    A campaign starts small: it takes days, or weeks, before it shows for everybody.
    """
    because = _because(check, since, up=up)
    if not because:
        return since, None
    start = day_of_rise(_part(check, here, because["group"]), less=A_BIT_LESS)
    if not start or start >= since:
        return since, because
    earlier = _because(check, start, up=up)
    return (start, earlier) if earlier else (since, because)


def _part(check: Check, here: Days, group: dict[str, str]) -> Days:
    """How many times everybody tries, each day, and how many times these people do."""
    those, _ = check.each_day(group)
    return {day: (tries, those.get(day, (0, 0))[0]) for day, (tries, _) in here.items()}


def _because(check: Check, since: date, *, up: bool = False) -> dict | None:
    """Those who are more since then, when this explains it."""
    more = who_comes_more(check.parts(since), check.last - since + DAY, up=up)
    if not more:
        return None
    who = dict([more.group])
    sides = check.sides(who, since)
    they, others = sides[True, True], sides.get((False, True)) or sides[False, False]
    less, most = (others, they) if up else (they, others)
    if they.people < PEOPLE or less.under(most) < CERTAIN:
        return None
    return {
        "group": who,
        "people": they.people,
        "part": more.part,
        "part_before": more.part_before,
        "share": more.share,
        "share_before": more.share_before,
        "elsewhere": more.elsewhere,
    }


def _told(check: Check, here: Days, since: date, because: dict | None) -> dict:
    """What everybody ends, and the part of those who are more."""
    before = [counts for day, counts in here.items() if day < since]
    told = {
        "elsewhere": None,
        "before": sum(done for _, done in before) / sum(tries for tries, _ in before),
    }
    parts = {}
    if because:
        told["because"] = because
        parts["part"] = _part(check, here, because["group"])
    now = check.sides({}, since)[True, True]
    return {
        **check.said({}, since, now),
        **told,
        "weeks": check.by_week(since, share=here, elsewhere={}, **parts),
    }

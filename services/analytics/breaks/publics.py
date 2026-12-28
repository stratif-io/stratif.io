"""A number that moves for everybody because others come, while nobody changes."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta

from services.analytics.analyses.chance import strength
from services.analytics.breaks.checks import (
    NEARLY_NONE,
    Part,
    Parts,
    has_habits,
    is_new_name,
)
from services.analytics.breaks.falls import BEFORE
from services.analytics.breaks.weeks import WEEK

# Another activity starts when those who were nearly nobody make more than this part of the
# starts.
NEARLY_ALL = 0.9
# One of two groups ends at most this share of what the other one does.
LESS = 0.75
# Less than this share of what they did, and by this many standard deviations: they have
# changed. More than this share of what they do now: they already came as much.
AS_MUCH, CERTAIN = 0.9, 3
# What their part explains of what moves. Much more than all of it says something else:
# the others have changed too.
EXPLAINS = 2 / 3, 3 / 2


@dataclass(frozen=True)
class More:
    """People who are more among those who start it."""

    group: tuple[str, str]
    # Their part of the starts, since then and before.
    part: float
    part_before: float
    # How often they end it since then, and before if they are known. Then the others.
    share: float
    share_before: float | None
    elsewhere: float
    # The share of what moves that comes from them.
    explains: float


def who_comes_more(parts: Parts, long: timedelta, *, up: bool = False) -> More | None:
    """The people who come more, when it explains why everybody ends it less.

    Or more, with ``up``. A group explains it when neither its people nor the others have
    changed: with the parts of before, as many would still be ended. ``long`` is how long
    they have been more.
    """
    totals: dict[str, Part] = defaultdict(Part)
    for (name, _), part in parts.items():
        totals[name] += part
    found = [
        more
        for (name, value), part in parts.items()
        if value is not None
        and is_more(part, long)
        and not is_new_name(totals[name] - part, parts.get((name, None), Part()))
        and (more := _more((name, value), part, totals[name], up=up))
    ]
    # Of those that explain it all, the smallest one says best who they are.
    return min(
        found,
        key=lambda one: (-min(one.explains, 1), one.part, one.group),
        default=None,
    )


def is_more(part: Part, long: timedelta) -> bool:
    """Whether they try more than just before. When others go away, only their part grows."""
    usual = part.lately * (long / (BEFORE * WEEK))
    return usual <= AS_MUCH * part.since.started


def _more(
    group: tuple[str, str], these: Part, everybody: Part, *, up: bool
) -> More | None:
    rest = everybody - these
    if not (these.since.is_known and rest.before.is_known):
        return None
    was = these.before.started / everybody.before.started
    part = these.since.started / everybody.since.started
    if part <= was or (was < NEARLY_NONE and part > NEARLY_ALL):
        return None
    others = rest.since if rest.since.is_known else rest.before
    low, high = (others, these.since) if up else (these.since, others)
    if low.share > LESS * high.share:
        return None
    has_changed = has_habits(these, everybody) and _has_moved(these, up=up)
    if has_changed or _has_moved(rest, up=up):
        return None
    now, before = everybody.since.share, everybody.before.share
    as_before = was * these.since.share + (1 - was) * others.share
    explains = (now - as_before) / (now - before) if now != before else 0
    least, most = EXPLAINS
    if not least <= explains <= most:
        return None
    usual = these.before.share if these.before.is_known else None
    return More(group, part, was, these.since.share, usual, others.share, explains)


def _has_moved(part: Part, *, up: bool) -> bool:
    """Whether these people end it less than they did, or more, and not by chance."""
    if not (part.before.is_known and part.since.is_known):
        return False
    low, high = (part.before, part.since) if up else (part.since, part.before)
    both = low + high
    far = strength(high.started, high.ended, both.started, both.ended)
    return low.share <= AS_MUCH * high.share and far >= CERTAIN

"""Since when a number is lower than it was, or higher, and whether it can be chance."""

from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from math import log, sqrt

from services.analytics.breaks.weeks import WEEK

# Weeks at least before a fall. With fewer tries than this, a week is read with the next.
BEFORE, TRIES = 4, 5
# One week in this many can already have been as low: a few tries say little.
EXCEPTION = 10
# Standard deviations. Hundreds of groups are looked at, on every step: with fewer, chance
# would find something in each application.
CERTAIN = 5
# Almost everybody ends some steps. A part of them can still fail by chance.
LEAST_SPREAD = 0.25
# Two shares, before a day and since, say the days much better than a single one. Each
# day is tried: the best of a hundred always says them a little better.
CLEAR = 8
# A new version reaches everybody little by little, in about this many weeks.
SPREADS = 2

# How many times people started, and ended, each day.
Days = Mapping[date, tuple[int, int]]


@dataclass(frozen=True)
class Move:
    """The first week of a fall, or of a rise."""

    week: int
    # In standard deviations.
    strength: float


def fall_of(
    started: Sequence[int], ended: Sequence[int], usual: Sequence[float], *, less: float
) -> Move | None:
    """The week from which people end fewer of the things that they start, until now.

    ``usual`` is the share that the others end, each week: what moves for everybody says
    nothing of some people. A week when nobody else tries says nothing either. There is no
    fall when they still end more than ``less`` of what is expected.
    """
    parts = _parts(started, ended, usual)
    falls = [_from(parts[:at], parts[at:], less) for at in range(BEFORE, len(parts))]
    best = max(filter(None, falls), key=lambda fall: fall.strength, default=None)
    return best if best and best.strength >= CERTAIN else None


def rise_of(
    started: Sequence[int], ended: Sequence[int], *, less: float
) -> Move | None:
    """The week from which people end more of the things that they start, until now.

    From the last week to the first one, it is a fall: they ended at most ``less`` of what
    they end now. Both have to last.
    """
    weeks = len(started)
    back = fall_of(started[::-1], ended[::-1], [1.0] * weeks, less=less)
    if not back or weeks - back.week < BEFORE:
        return None
    return Move(weeks - back.week, back.strength)


@dataclass(frozen=True)
class _Part:
    """A week, or a few of them when people do not try much."""

    week: int
    tries: int
    done: int
    # How many they would end with the share of the others.
    would: float

    @property
    def level(self) -> float:
        return self.done / self.would

    def __add__(self, other: "_Part") -> "_Part":
        return _Part(
            self.week,
            self.tries + other.tries,
            self.done + other.done,
            self.would + other.would,
        )


def _parts(
    started: Sequence[int], ended: Sequence[int], usual: Sequence[float]
) -> list[_Part]:
    parts: list[_Part] = []
    for week, (tries, done, share) in enumerate(
        zip(started, ended, usual, strict=True)
    ):
        if not share:
            continue
        part = _Part(week, tries, done, tries * share)
        if parts and parts[-1].tries < TRIES:
            parts[-1] += part
        else:
            parts.append(part)
    if len(parts) > 1 and parts[-1].tries < TRIES:
        last = parts.pop()
        parts[-1] += last
    return parts if parts and parts[0].tries >= TRIES else []


def _from(before: Sequence[_Part], since: Sequence[_Part], less: float) -> Move | None:
    levels = sorted(part.level for part in before)
    if max(part.level for part in since) >= levels[len(levels) // EXCEPTION]:
        return None
    past, now = sum(before[1:], before[0]), sum(since[1:], since[0])
    expected = past.level * now.would
    if now.done > less * expected:
        return None
    spread = expected * max(1 - expected / now.tries, LEAST_SPREAD)
    # What was usual is not known for sure either.
    spread *= 1 + expected / past.done
    return Move(now.week, (expected - now.done) / sqrt(spread + 0.5))


def day_of_fall(days: Days, *, less: float) -> date | None:
    """The day that separates best the days when people ended it from those since.

    There is none when they still end more than ``less`` of what they did, or when a
    single share says it as well. What comes little by little starts before that day,
    unless people ended it again in between.
    """
    return _day_of_turn(days, less, up=False)


def day_of_rise(days: Days, *, less: float) -> date | None:
    """The same when they end more of it: before, it was at most ``less`` of that."""
    return _day_of_turn(days, less, up=True)


def _day_of_turn(days: Days, less: float, *, up: bool) -> date | None:
    best = _best_cut(days, less, up=up)
    if not best:
        return None
    earlier = {day: days[day] for day in days if day < best}
    start = _best_cut(earlier, less, up=up)
    if start and start >= best - SPREADS * WEEK:
        best = best if is_over(earlier, start, less=less, up=up) else start
    return _first_unusual(days, best, less, up=up)


def _has_turned(before: float, since: float, less: float, *, up: bool) -> bool:
    low, high = (before, since) if up else (since, before)
    return low <= less * high


def _first_unusual(days: Days, since: date, less: float, *, up: bool) -> date:
    """The first day, from this one, that is not the same every week, as a Sunday can be."""
    before = {day: counts for day, counts in days.items() if day < since}
    broken = _share([counts for day, counts in days.items() if day >= since])
    for day in sorted(day for day in days if day >= since):
        same = [before[other] for other in before if other.weekday() == day.weekday()]
        usual = _share(before.values())
        if not same or not _has_turned(usual, _share(same), less, up=up):
            return day
        if _fits(*days[day], broken) > _fits(*days[day], _share(same)):
            return day
    return since


def _share(counts: Collection[tuple[int, int]]) -> float:
    return sum(done for _, done in counts) / sum(tries for tries, _ in counts)


def _best_cut(days: Days, less: float, *, up: bool) -> date | None:
    known = min(days) + BEFORE * WEEK
    turns = [
        cut
        for cut in _cuts(days)
        if cut.day >= known and _has_turned(cut.before, cut.since, less, up=up)
    ]
    best = max(turns, key=lambda cut: cut.gain, default=None)
    return best.day if best and best.gain >= CLEAR else None


def is_over(days: Days, since: date, *, less: float, up: bool = False) -> bool:
    """Whether another day separates them later: people end it as before since then."""
    usual = _share([counts for day, counts in days.items() if day < since])
    later = _cuts({day: counts for day, counts in days.items() if day >= since})
    return any(
        cut.gain >= CLEAR and not _has_turned(usual, cut.since, less, up=up)
        for cut in later
    )


@dataclass(frozen=True)
class _Cut:
    """A day, the share that people end before it, and since."""

    day: date
    before: float
    since: float
    # How much better these two say the days than a single share.
    gain: float


def _cuts(days: Days) -> list[_Cut]:
    started = sum(tries for tries, _ in days.values())
    ended = sum(done for _, done in days.values())
    alone = _fits(started, ended)
    tries = done = 0
    cuts = []
    for day in sorted(days):
        if tries and tries < started:
            left, rest = started - tries, ended - done
            gain = _fits(tries, done) + _fits(left, rest) - alone
            cuts.append(_Cut(day, done / tries, rest / left, gain))
        tries, done = tries + days[day][0], done + days[day][1]
    return cuts


def _fits(tries: int, done: int, share: float | None = None) -> float:
    """How well a share explains these tries, else their own: the logarithm of the
    likelihood."""
    share = min(max(done / tries if share is None else share, 1e-6), 1 - 1e-6)
    return done * log(share) + (tries - done) * log(1 - share)

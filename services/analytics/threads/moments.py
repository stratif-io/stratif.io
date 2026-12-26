"""What is worth telling in a history, from how many people came in each week or month.

A moment is one of these parts, or a few in a row: the start, a rise that lasts, the
record. What is said of it is true whatever the numbers: a part that is cut, because the
period stops in its middle or because it is not over, is not compared with the others.
"""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from math import log
from statistics import fmean, median
from typing import Literal

from services.analytics.analyses.chance import strength

MOST = 5  # moments: more of them is not a summary any more

# From one week or month to the next, numbers move by a tenth for no reason, and small
# ones by chance. A new level has to explain more than that.
NOISE, NEW_LEVEL = 0.1, 6
# This much more, or as much less, is a rise or a fall. This much is a record.
STEP, RECORD = 1.3, 1.2
# A climb: this many parts, almost all in their order, that end this much higher, and no
# step that makes most of it.
CLIMB, IN_ORDER, HIGHER, MOST_OF_IT = 5, 0.75, 1.5, 0.4
SURE = 2.6  # standard deviations

# A habit changes by this share of the people. What nobody did before needs less.
CHANGE, NEW = 0.15, 0.05
LASTS = 2  # parts, before and after
CERTAIN = 4  # standard deviations: there are many events, and many moments

# What stays when there is too much to tell, the most important first.
KINDS = (
    *("start", "now", "record", "climb", "slide"),
    *("rise", "fall", "steady", "quiet"),
)
Kind = Literal[
    "start", "now", "record", "climb", "slide", "rise", "fall", "steady", "quiet"
]


@dataclass(frozen=True)
class Part:
    """A day, a week, a month: how many people came."""

    people: int
    # False when the period cuts it, or when it is not over.
    whole: bool = True


@dataclass(frozen=True)
class Moment:
    kind: Kind
    # The first and the last of its parts.
    first: int
    last: int
    # The part to compare it with.
    before: int | None = None
    # After a rise or a fall, the last part that does not go back.
    until: int | None = None
    # No other part has as many people. "record" says it already.
    is_record: bool = False


@dataclass(frozen=True)
class Change:
    """A thing that people do more, or less, from a part on."""

    event: str
    since: int
    # The share of the people who did it, on each side.
    before: float
    after: float

    @property
    def is_new(self) -> bool:
        return self.before == 0


def moments(
    parts: Sequence[Part], *, unit: str, starts: bool = False, runs: bool = False
) -> list[Moment]:
    """What to tell, in its order. With ``starts``, nothing comes before the first part.

    With ``runs``, the last part is not over yet.
    """
    if not parts:
        return []
    found = [*_ends(parts, unit, starts, runs), *_between(parts, unit)]
    kept = sorted(found, key=lambda one: KINDS.index(one.kind))[:MOST]
    return sorted(kept, key=lambda one: (one.first, one.last))


def _ends(
    parts: Sequence[Part], unit: str, starts: bool, runs: bool
) -> Iterator[Moment]:
    most = max(part.people for part in parts)
    is_alone = len(parts) > 2 and sum(part.people == most for part in parts) == 1
    last = len(parts) - 1
    if starts:
        yield Moment("start", 0, 0, is_record=is_alone and parts[0].people == most)
    if runs and unit != "day" and (last or not starts):
        yield Moment(
            "now", last, last, is_record=is_alone and parts[last].people == most
        )


def _between(parts: Sequence[Part], unit: str) -> Iterator[Moment]:
    """The whole parts, which can be compared."""
    whole = [at for at, part in enumerate(parts) if part.whole]
    if len(whole) < 3:
        return
    start = whole[0]
    people = [part.people for part in parts[start : whole[-1] + 1]]
    for one in _shape(people, unit):
        yield replace(
            one,
            first=one.first + start,
            last=one.last + start,
            before=None if one.before is None else one.before + start,
            until=None if one.until is None else one.until + start,
        )


def _shape(people: Sequence[int], unit: str) -> Iterator[Moment]:
    flat = levels(people)
    best = people.index(max(people))
    is_record = range(best, best + 1) in flat and people[best] >= RECORD * median(
        people
    )
    record = Moment("record", best, best, before=best - 1 if best else None)
    if unit == "day":  # days have their weekends: the one before says nothing
        if is_record:
            yield replace(record, before=None)
        return

    slope = _slope(people, flat)
    if slope:
        yield slope
    told = range(slope.first, slope.last + 1) if slope else range(0)
    if is_record and best not in told:
        yield record
    if len(flat) == 1 and not slope:
        yield Moment("steady", 0, len(people) - 1)

    rise, fall = (_step(people, flat, told, up=up) for up in (True, False))
    if rise and not (is_record and rise.first == best):
        yield rise
        before = next(level for level in flat if level.stop - 1 == rise.before)
        lowest = min(flat, key=lambda level: _mean(people, level))
        if before == lowest and len(before) >= LASTS:
            yield Moment("quiet", before.start, before.stop - 1)
    if fall:
        yield fall


def levels(people: Sequence[int]) -> list[range]:
    """The stretches where about as many people come each time.

    They are those that leave the least to explain, when a new one has its price.
    """
    sums, squares = [0], [0]
    for count in people:
        sums.append(sums[-1] + count)
        squares.append(squares[-1] + count * count)

    def cost(start: int, stop: int) -> float:
        size, total = stop - start, sums[stop] - sums[start]
        mean = total / size
        usual = mean + (NOISE * mean) ** 2
        return (squares[stop] - squares[start] - total * mean) / usual if mean else 0

    # The best way to reach each part, and where its last level starts.
    best: list[tuple[float, int]] = [(0, 0)]
    for stop in range(1, len(people) + 1):
        best.append(
            min(
                (best[start][0] + cost(start, stop) + NEW_LEVEL, start)
                for start in range(stop)
            )
        )
    found: list[range] = []
    stop = len(people)
    while stop:
        start = best[stop][1]
        found.append(range(start, stop))
        stop = start
    return found[::-1]


def _slope(people: Sequence[int], flat: Sequence[range]) -> Moment | None:
    """The longest time with more and more people, or with less and less."""
    found = [
        Moment("climb" if up else "slide", first, last)
        for up in (True, False)
        for first, last in _in_order(people, up)
        if _times(people[first], people[last], up) >= HIGHER
        and abs(_apart(people[first], people[last])) >= SURE
        and not _is_a_step(people, flat, range(first, last + 1), up)
    ]
    return max(found, key=lambda one: one.last - one.first, default=None)


def _in_order(people: Sequence[int], up: bool) -> Iterator[tuple[int, int]]:
    """The parts between which almost any two are in the right order."""
    for first in range(len(people)):
        good = 0
        for last in range(first + 1, len(people)):
            before = people[first:last]
            good += sum(
                (count < people[last]) - (count > people[last]) for count in before
            )
            size = last - first + 1
            pairs = size * (size - 1) / 2
            if size >= CLIMB and (good if up else -good) >= IN_ORDER * pairs:
                yield first, last


def _is_a_step(
    people: Sequence[int], flat: Sequence[range], told: range, up: bool
) -> bool:
    """A single step makes most of it: this is the one to tell.

    A step is large when the two parts are apart, and also the levels that they are in.
    """
    steps = [
        log(_times(people[before.stop - 1], people[after.start], up) or 1)
        + log(_times(_mean(people, before), _mean(people, after), up) or 1)
        for before, after in zip(flat, flat[1:], strict=False)
        if before.stop - 1 in told and after.start in told
    ]
    whole = log(_times(people[told[0]], people[told[-1]], up))
    return max(steps, default=0) / 2 > MOST_OF_IT * whole


def _step(
    people: Sequence[int], flat: Sequence[range], told: range, *, up: bool
) -> Moment | None:
    """The largest rise, or fall, from a level to the next one.

    A single part that is alone between two levels is not one. The first part can be,
    and so can the last: nobody knows yet whether it will last.
    """
    steady = [
        level for level in flat if len(level) >= LASTS or level in (flat[0], flat[-1])
    ]

    def size(pair: tuple[range, range]) -> tuple[bool, float]:
        before, after = (_mean(people, level) for level in pair)
        return len(pair[1]) >= LASTS, _times(before, after, up)

    found = [
        (before, after)
        for before, after in zip(steady, steady[1:], strict=False)
        if not (before.stop - 1 in told and after.start in told)
        and size((before, after))[1] >= STEP
        and _times(people[before.stop - 1], people[after.start], up) >= STEP
    ]
    if not found:
        return None
    before, after = max(found, key=size)
    first, middle = after.start, (_mean(people, before) + _mean(people, after)) / 2
    until = first
    while until + 1 < len(people) and (people[until + 1] > middle) == up:
        until += 1
    return Moment(
        "rise" if up else "fall",
        first,
        first,
        before=before.stop - 1,
        until=until if until > first else None,
    )


def _mean(people: Sequence[int], level: range) -> float:
    return fmean(people[level.start : level.stop])


def _times(before: float, after: float, up: bool) -> float:
    """How many times more people, or how many times less."""
    small, large = (before, after) if up else (after, before)
    return large / small if small else float(large > 0) * 100


def _apart(before: float, after: float) -> float:
    """In standard deviations, when people come one by one."""
    return (after - before) / ((after + before) ** 0.5 or 1)


def changed(came: Sequence[int], done: Mapping[str, Sequence[int]]) -> Change | None:
    """The habit that has changed the most, when one has, and since which part.

    ``came`` counts the people of each part, and ``done`` those who did each thing.
    """
    found = [
        change
        for event, counts in done.items()
        for change in _changes(event, counts, came)
    ]
    return max(found, key=lambda one: abs(one.after - one.before), default=None)


def _changes(
    event: str, counts: Sequence[int], came: Sequence[int]
) -> Iterator[Change]:
    everybody, all_did = sum(came), sum(counts)
    shares = [
        count / people if people else 0
        for count, people in zip(counts, came, strict=True)
    ]
    found = []
    for since in range(LASTS, len(came) - LASTS + 1):
        people, did = sum(came[since:]), sum(counts[since:])
        if not people or people == everybody:
            continue
        before = (all_did - did) / (everybody - people)
        change = Change(event, since, before, did / people)
        first, then = shares[:since], shares[since:]
        # Not a single part is on the other side.
        is_clear = max(first) < min(then) or max(then) < min(first)
        size = abs(change.after - change.before)
        sure = abs(strength(people, did, everybody, all_did))
        if is_clear and sure >= CERTAIN and size >= (NEW if change.is_new else CHANGE):
            found.append((sure, change))
    if found:
        yield max(found, key=lambda one: one[0])[1]

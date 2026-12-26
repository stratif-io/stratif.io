"""What is worth telling in a history, from how many people came in each week or month.

A moment is one of these parts, or a few in a row: the start, a rise that lasts, the
record. What is said of it is true whatever the numbers: a part that is cut, because the
period stops in its middle or because it is not over, is not compared with the others.
"""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from itertools import pairwise, takewhile
from math import inf, log
from statistics import fmean, median
from typing import Literal

from services.analytics.analyses.chance import strength

MOST = 5  # moments: more of them is not a summary any more

# From one week or month to the next, numbers move by chance, and by up to a tenth for no
# reason: the months are not as long as each other. A new level has to explain more.
LEAST_NOISE, MOST_NOISE, NEW_LEVEL = 0.03, 0.1, 6
# By chance, three parts in four are closer to their neighbours than this many noises.
AS_FAR = 2.8
# This much more, or as much less, is a move. This much is a record.
STEP, RECORD = 1.3, 1.2
# From one part to the next, a move that makes this share of a slope is what to tell of it.
MOST_OF_IT = 0.4
# A part that is this many times further from its neighbours than they usually are.
EXCEPTION = 3
# After a slope, this many parts that are this close to each other are steady.
STEADY, CLOSE = 3, 1.15
# A slope has not started yet when this share of its time is gone, and nothing has moved.
LATE = 0.2

# A habit changes by this share of the people. What nobody did before needs less.
CHANGE, NEW = 0.15, 0.05
LASTS = 2  # parts, before and after
CERTAIN = 4  # standard deviations: there are many events, and many moments

# What stays when there is too much to tell. Then the last move, and the largest ones.
ALWAYS = ("start", "now", "record")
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
    # More people came, or fewer, and about as many did it: the others are the reason.
    by_others: bool = False

    @property
    def is_new(self) -> bool:
        return self.before == 0

    def is_seen_in(self, difference: float) -> bool:
        """Whether this difference of shares is as clear, and on the same side."""
        is_same_side = (difference > 0) == (self.after > self.before)
        return is_same_side and abs(difference) >= (NEW if self.is_new else CHANGE)


def moments(
    parts: Sequence[Part], *, unit: str, starts: bool = False, runs: bool = False
) -> list[Moment]:
    """What to tell, in its order. With ``starts``, nothing comes before the first part.

    With ``runs``, the last part is not over yet.
    """
    if not parts:
        return []
    found = [*_ends(parts, unit, starts, runs), *_between(parts, unit)]
    people = [part.people for part in parts]
    last_move = max((one.last for one in found if _size(people, one)), default=None)

    def matters(one: Moment) -> tuple[bool, float]:
        return one.kind in ALWAYS or one.last == last_move, _size(people, one)

    kept = sorted(found, key=matters, reverse=True)[:MOST]
    return sorted(kept, key=lambda one: (one.first, one.last))


def _size(people: Sequence[int], one: Moment) -> float:
    """How large a move is, up or down. What is steady is not one."""
    if one.kind in ("climb", "slide"):
        return _far(people[one.first], people[one.last])
    if one.kind in ("rise", "fall") and one.before is not None:
        return _far(people[one.before], people[one.first])
    return 0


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


def _shape(people: Sequence[int], unit: str) -> list[Moment]:
    """The moves, each from where the one before ends, and what is steady."""
    flat = levels(people)
    alone = [level.start for level in flat if len(level) == 1]
    best = people.index(max(people))
    is_record = best in alone and people[best] >= RECORD * median(people)
    if unit == "day":  # days have their weekends: the one before says nothing
        return [Moment("record", best, best)] if is_record else []

    exceptions = [at for at in alone if _is_exception(people, at)]
    kept = [at for at in range(len(people)) if at not in exceptions]
    told = [_at(one, kept) for one in _moves([people[at] for at in kept])]
    if not told and len(flat) == 1:
        return [Moment("steady", 0, len(people) - 1)]
    return list(_with_record(people, told, best, is_record))


def _is_exception(people: Sequence[int], at: int) -> bool:
    """Far above both its neighbours, or far below, when the others are close.

    A campaign that lasts a month is not how an application grows.
    """
    if at in (0, len(people) - 1):
        return False
    before, count, after = people[at - 1 : at + 2]
    if (count > before) != (count > after):
        return False
    steps = [_far(*pair) for pair in pairwise(people)]
    usual = median([*steps[: at - 1], *steps[at + 1 :]] or [0])
    far = min(steps[at - 1], steps[at])
    return far > max(log(RECORD), _far(before, after), EXCEPTION * usual)


def _at(one: Moment, parts: Sequence[int]) -> Moment:
    """The same moment among all the parts, when it was found among some of them."""
    return replace(
        one,
        first=parts[one.first],
        last=parts[one.last],
        before=None if one.before is None else parts[one.before],
        until=None if one.until is None else parts[one.until],
    )


def _with_record(
    people: Sequence[int], told: Sequence[Moment], best: int, is_record: bool
) -> Iterator[Moment]:
    """With the part that has the most people, unless a slope leads to it."""
    record = Moment("record", best, best, before=best - 1 if best else None)
    goes_down = any(one.first == best and one.kind == "slide" for one in told)
    for one in told:
        if one.kind == "climb" and one.last == best and is_record:
            before = replace(one, last=best - 1)
            usual = _size(people, before) / (before.last - before.first or 1)
            if _far(people[best - 1], people[best]) > EXCEPTION * usual:
                yield from (before, record)
                continue
        elif one.kind == "rise" and one.first == best and (is_record or goes_down):
            yield record
            continue
        yield one
    if is_record and not any(best in (one.first, one.last, one.before) for one in told):
        yield record


def levels(people: Sequence[int]) -> list[range]:
    """The stretches where about as many people come each time.

    They are those that leave the least to explain, when a new one has its price.
    """
    noise = _noise(people)
    sums, squares = [0], [0]
    for count in people:
        sums.append(sums[-1] + count)
        squares.append(squares[-1] + count * count)

    def cost(start: int, stop: int) -> float:
        size, total = stop - start, sums[stop] - sums[start]
        mean = total / size
        usual = mean + (noise * mean) ** 2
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


def _noise(people: Sequence[int]) -> float:
    """How much the numbers move for no reason: how far each one is from its neighbours."""
    far = sorted(
        abs(before - 2 * count + after) / count
        for before, count, after in zip(people, people[1:], people[2:], strict=False)
        if count
    )
    if not far:
        return MOST_NOISE
    usual = far[3 * len(far) // 4] / AS_FAR
    return min(max(usual, LEAST_NOISE), MOST_NOISE)


def _moves(people: Sequence[int]) -> list[Moment]:
    """The slopes and the steps, with the calm before the first one and what is steady."""
    flat = levels(people)
    usual = [_mean(people, level) for level in flat for _ in level]
    shape = Shape(people, usual, _noise(people))
    moves = [
        move
        for first, last in pairwise(shape.turns())
        for move in shape.between(first, last)
    ]
    if not moves:
        return []
    first, last = moves[0], moves[-1]
    lowest = min(flat, key=lambda level: _mean(people, level))
    if (
        first.kind == "rise"
        and lowest.stop - 1 == first.before
        and len(lowest) >= LASTS
    ):
        moves.insert(0, Moment("quiet", lowest.start, lowest.stop - 1))
    rest = people[last.last + 1 :]
    is_slope = last.kind in ("climb", "slide")
    if is_slope and len(rest) >= STEADY and max(rest) <= CLOSE * min(rest):
        moves.append(Moment("steady", last.last + 1, len(people) - 1))
    return moves


@dataclass(frozen=True)
class Shape:
    """How many people came in each part, and how many usually come at that time."""

    people: Sequence[int]
    usual: Sequence[float]
    # How much the numbers move for no reason.
    noise: float

    def turns(self) -> list[int]:
        """Where the numbers stop going up, or down: the bottom and the top of each move.

        A way back is one when the next part says it too. The last part has none: it is
        the last news.
        """
        turns: list[int] = []
        low = high = 0
        up: bool | None = None
        for at in range(1, len(self.people)):
            if up is not True and self._has_moved(low, at, up=True):
                turns += [low] if turns else [self._highest(0, low), low]
                up, high = True, self._highest(low, at)
            elif up is not False and self._has_moved(high, at, up=False):
                turns += [high] if turns else [self._lowest(0, high), high]
                up, low = False, self._lowest(high, at)
            high, low = self._highest(high, at), self._lowest(low, at)
        return [*turns, high if up else low] if turns else []

    def _has_moved(self, start: int, at: int, up: bool) -> bool:
        those = range(at, min(at + LASTS, len(self.people)))
        return all(self._is_move(start, one, up) for one in those)

    def _is_move(self, start: int, end: int, up: bool) -> bool:
        """Large enough to be told, from one level to another one."""
        is_other = self.usual[start] != self.usual[end]
        is_so = is_other and (self.usual[end] > self.usual[start]) == up
        return is_so and _times(self.people[start], self.people[end], up) >= STEP

    def _highest(self, first: int, last: int) -> int:
        return max(range(first, last + 1), key=self.people.__getitem__)

    def _lowest(self, first: int, last: int) -> int:
        return min(range(first, last + 1), key=self.people.__getitem__)

    def between(self, first: int, last: int) -> Iterator[Moment]:
        """A slope, or the step that makes most of it with what comes before and after."""
        up = self.people[last] > self.people[first]
        if not self._is_move(first, last, up):
            return
        first = self._end_of_calm(first, last)
        step = self._step(first, last, up)
        if not step:
            yield Moment("climb" if up else "slide", first, last)
            return
        before, after = step
        told = self._rise_or_fall(before, after)
        yield from self.between(first, before)
        yield told
        for one in self.between(after, last):
            is_next = one.first == after and one.kind in ("climb", "slide")
            yield replace(one, first=told.first) if is_next else one

    def _end_of_calm(self, first: int, last: int) -> int:
        """Where a slope starts. Often, nothing moves for a while before it."""
        people, height = self.people, self.people[last] - self.people[first]

        def late(at: int) -> float:
            """The share of the time that has gone by, less the one of the way."""
            time = (at - first) / (last - first)
            return time - (people[at] - people[first]) / height

        near = log(1 + AS_FAR * self.noise)
        calm = takewhile(
            lambda at: _far(people[first], people[at]) <= near, range(first, last)
        )
        end = max(calm, key=late)
        return end if late(end) >= LATE else first

    def _step(self, first: int, last: int, up: bool) -> tuple[int, int] | None:
        """The two parts between which most of a move is made, if there are some.

        A step has to last, or to be the end of the move. Another one can come just before
        it, or just after: what is between two levels is neither.
        """
        people = self.people
        steps = {
            at: _times(people[at], people[at + 1], up) for at in range(first, last)
        }
        whole = _far(people[first], people[last])
        for at in sorted(steps, key=steps.__getitem__, reverse=True):
            is_most = log(steps[at]) > MOST_OF_IT * whole
            if not (is_most and self._is_move(at, at + 1, up)):
                return None
            middle = (people[at] + people[at + 1]) / 2
            if at + 1 == last or (people[at + 2] > middle) == up:
                break
        if at > first and steps[at - 1] >= STEP:
            return at - 1, at + 1
        if at + 1 < last and steps[at + 1] >= STEP:
            return at, at + 2
        return at, at + 1

    def _rise_or_fall(self, before: int, after: int) -> Moment:
        """From a level to another one. It starts with what is nearer to the second."""
        up = self.people[after] > self.people[before]
        middle = (self.usual[before] + self.usual[after]) / 2

        def is_nearer(at: int) -> bool:
            return (self.people[at] > middle) == up

        first = next((at for at in range(before + 1, after) if is_nearer(at)), after)
        until = first
        while until + 1 < len(self.people) and is_nearer(until + 1):
            until += 1
        return Moment(
            "rise" if up else "fall",
            first,
            first,
            before=before,
            until=until if until > first else None,
        )


def _mean(people: Sequence[int], level: range) -> float:
    return fmean(people[level.start : level.stop])


def _times(before: float, after: float, up: bool) -> float:
    """How many times more people, or how many times less."""
    small, large = (before, after) if up else (after, before)
    return large / small if small else float(large > 0) * 100


def _far(before: float, after: float) -> float:
    """How large a move is, up or down."""
    return abs(log(_times(before, after, after > before) or 1))


def _apart(before: float, after: float) -> float:
    """In standard deviations, when people come one by one."""
    return (after - before) / ((after + before) ** 0.5 or 1)


def changes(came: Sequence[int], done: Mapping[str, Sequence[int]]) -> list[Change]:
    """The habits that have changed, and since which part. The largest change comes first.

    ``came`` counts the people of each part, and ``done`` those who did each thing.
    """
    found = [
        change
        for event, counts in done.items()
        for change in _changes(event, counts, came)
    ]
    return sorted(found, key=lambda one: (one.by_others, -abs(one.after - one.before)))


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
        people, did = (sum(numbers[since:]) for numbers in (came, counts))
        if not people or people == everybody:
            continue
        # In each part, on average.
        came_before, did_before = (fmean(numbers[:since]) for numbers in (came, counts))
        came_since, did_since = (fmean(numbers[since:]) for numbers in (came, counts))
        change = Change(
            event,
            since,
            before=did_before / came_before,
            after=did_since / came_since,
            by_others=_ratio(came_before, came_since) > _ratio(did_before, did_since),
        )
        first, then = shares[:since], shares[since:]
        # Not a single part is on the other side.
        is_clear = max(first) < min(then) or max(then) < min(first)
        is_large = change.is_seen_in(change.after - change.before)
        sure = abs(strength(people, did, everybody, all_did))
        if is_clear and is_large and sure >= CERTAIN:
            found.append((sure, change))
    if found:
        yield max(found, key=lambda one: one[0])[1]


def _ratio(before: float, after: float) -> float:
    """How many times more, or less."""
    small, large = sorted((before, after))
    return large / small if small else inf

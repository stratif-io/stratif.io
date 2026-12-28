"""Whether two things go together more often than chance would have it."""

from collections.abc import Sequence
from math import copysign, log, sqrt
from statistics import NormalDist
from typing import NamedTuple

CHANCE = 1.64  # standard deviations: chance goes further 1 time in 20

LEAST = 10  # people in a group that is talked about, and out of it
RISK = 0.01  # of telling something that chance did, however many groups there are
# Worth telling: five people more out of a hundred, or this many times more when the
# percentages show it. 4% against 2% is twice as many.
POINTS, TIMES, SEEN = 0.05, 1.2, 0.01


class Compared(NamedTuple):
    """The people of a group, how many of them reach the goal, and those of everybody."""

    people: int
    reached: int
    everybody: int
    all_reached: int

    @property
    def share(self) -> float:
        return self.reached / self.people

    @property
    def share_of_others(self) -> float:
        return (self.all_reached - self.reached) / (self.everybody - self.people)


def strength(did: int, reached: int, everybody: int, all_reached: int) -> float:
    """How much more often those who did it reach the goal than the others.

    In standard deviations. Under ``CHANCE``, it says nothing.
    """
    others, missed = everybody - did, everybody - all_reached
    spread = did * others * all_reached * missed
    if not spread:
        return 0
    more = reached * others - (all_reached - reached) * did
    return more * sqrt(everybody / spread)


def differences(compared: Sequence[Compared]) -> list[float]:
    """How far each group is from the others, in standard deviations.

    Nothing when it is not worth telling, nor when chance can do it: the more groups there
    are, the further chance goes.
    """
    looks = sum(is_enough(one.people, one.everybody) for one in compared) or 1
    certain = NormalDist().inv_cdf(1 - RISK / 2 / looks)
    far = [_far(one) if _is_much(one) else 0 for one in compared]
    return [one if one >= certain else 0 for one in far]


def is_enough(people: int, everybody: int) -> bool:
    """Whether there are enough people in a group, and out of it, to compare them."""
    return min(people, everybody - people) >= LEAST


def _is_much(one: Compared) -> bool:
    if not is_enough(one.people, one.everybody):
        return False
    low, high = sorted((one.share, one.share_of_others))
    # 25% is five points more than 20%, whatever the last digit of a float says.
    points, more = round(high - low, 6), round(high - TIMES * low, 6)
    return points >= POINTS or (points >= SEEN and more >= 0)


def _far(one: Compared) -> float:
    """The same as ``strength``, which says too much when few people reach the goal.

    This one goes with how likely each number is, half a person closer to chance.
    """
    usual = one.people * one.all_reached / one.everybody
    more = one.reached - usual
    reached = one.reached - copysign(min(0.5, abs(more)), more)
    others = one.everybody - one.people - one.all_reached
    numbers = (
        (reached, usual),
        (one.people - reached, one.people - usual),
        (one.all_reached - reached, one.all_reached - usual),
        (others + reached, others + usual),
    )
    said = sum(some * log(some / as_all) for some, as_all in numbers if some > 0)
    # Of two groups, both are as far from the other one: to the last digit.
    return round(sqrt(2 * max(0, said)), 6)

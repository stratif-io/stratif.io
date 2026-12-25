"""Whether two things go together more often than chance would have it."""

from math import sqrt

CHANCE = 1.64  # standard deviations: chance goes further 1 time in 20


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

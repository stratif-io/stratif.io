"""What is worth saying about some people, and what goes without saying.

A row of a look is worth saying when it is much more often true of these people than of
the others, unless the choice that separates them has already said it.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from math import asin, sqrt

from services.analytics.analyses.chance import strength
from services.analytics.threads.stitches import Did, Is, Stitch

# They are this many at least, this much more often than the others, and this far from
# chance: many values are compared, and some always look odd.
ENOUGH, FAR, SURE = 5, 0.08, 2.6
# Of the people, when it is worth seeing that they did nothing else.
MANY = 0.3
# Values per person: over this, a property says what people did, not who they are.
SEVERAL = 1.5
# Without a value, all that is known is that nobody has said it. But people who come
# from nowhere typed the address, or followed a link that hides itself.
NOWHERE = "marketing"


@dataclass(frozen=True)
class Counted:
    """A row of a look: how many of these people, and how many of the others."""

    value: str | None
    people: int
    others: int | None
    # Not something that they did: they did nothing else.
    ends: bool = False


def best_of(
    rows: Sequence[Counted],
    people: int,
    others: int,
    split: Stitch | None,
    kind: str | None = None,
    of: str | None = None,
) -> tuple[float, Counted | None]:
    """The row to look at first, when there is one, and by how much it leads.

    ``split`` is the choice that separates these people from the others. ``kind`` is the
    category of the property that the rows are about, and ``of`` the one of the choice.
    """
    leads = [(_lead(row, people, others, split, kind), row) for row in rows]
    lead, best = max(leads, key=lambda one: one[0], default=(0.0, None))
    if not lead or not best or best.ends:
        return (lead, best) if lead else (0.0, None)
    compared = [row for row in rows if row.others is not None]
    if not any(row.others for row in compared if row.value is not None):
        return 0.0, None  # the others have no value to compare with
    if isinstance(split, Did) and not split.no:
        several = sum(row.people + (row.others or 0) for row in compared)
        if kind and several > SEVERAL * (people + others):
            return 0.0, None
    if isinstance(split, Is) and kind == of and kind not in (None, "other"):
        return 0.0, None  # a country and its time zone, a system and its browser
    return lead, best


def _lead(
    row: Counted, people: int, others: int, split: Stitch | None, kind: str | None
) -> float:
    share = row.people / people if people else 0
    if row.people < ENOUGH:
        return 0
    if row.ends:
        return share if share >= MANY else 0
    if not others or row.others is None:
        return 0
    if row.value is None and kind != NOWHERE:
        return 0
    if share == 1 and isinstance(split, Did) and not split.no:
        return 0  # the event itself has this value
    usual = row.others / others
    all_who_have = row.people + row.others
    sure = strength(people, row.people, people + others, all_who_have) > SURE
    return _between(usual, share) if share - usual >= FAR and sure else 0


def _between(one: float, other: float) -> float:
    """How far apart two shares are (Cohen's h).

    18% is further from 4% than 82% from 67%.
    """
    return 2 * (asin(sqrt(other)) - asin(sqrt(one)))

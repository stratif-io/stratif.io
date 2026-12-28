"""What is worth saying about some people, and what goes without saying.

A row of a look is worth saying when it is much more often true of these people than of
the others, unless the choice that separates them has already said it.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from math import asin, sqrt

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.chance import strength
from services.analytics.threads.stitches import (
    Behind,
    Came,
    Did,
    Is,
    Often,
    Returned,
    Stitch,
)

# They are this many at least, this much more often than the others, and this far from
# chance: many values are compared, and some always look odd.
ENOUGH, FAR, SURE = 5, 0.08, 2.6
# Of the people, when it is worth seeing that they did nothing else.
MANY = 0.3
# Rows per person: over this, they say how much people do, not who they are.
SEVERAL = 1.5
# Without a value, all that is known is that nobody has said it. But people who come
# from nowhere typed the address, or followed a link that hides itself.
NOWHERE = "marketing"
# In the name of a property that changes with time, whoever the people are.
VERSION = "version"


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
    kind: str = "property",
    category: str | None = None,
) -> tuple[float, Counted | None]:
    """The row to look at first, when there is one, and by how much it leads.

    ``split`` is the choice that separates these people from the others, ``kind`` is the
    one of the look, and ``category`` the one of the property that it is about.
    """
    leads = [(_lead(row, people, others, split, category), row) for row in rows]
    lead, best = max(leads, key=lambda one: one[0], default=(0.0, None))
    if not lead or not best or best.ends:
        return (lead, best) if lead else (0.0, None)
    compared = [row for row in rows if row.others is not None]
    if not any(row.others for row in compared if row.value is not None):
        return 0.0, None  # the others have no value to compare with
    does_more = isinstance(split, Did | Returned | Often | Behind) and not split.no
    if does_more and kind != "events":
        # So they have more of everything.
        several = sum(row.people + (row.others or 0) for row in compared)
        if several > SEVERAL * (people + others):
            return 0.0, None
    return lead, best


def can_compare(
    chosen: Sequence[Stitch],
    kinds: Mapping[str, str | None],
    kind: str,
    of: str | None = None,
) -> bool:
    """Whether a look can tell these people from the others.

    Not when the choice itself makes the difference. A month has its own days, less of
    them to come back, and its own version of an application. Without Linux, each other
    system has a larger share. ``chosen`` is what separates these people from the others,
    ``kinds`` the category of each property, and ``of`` the property of the look.
    """
    says_when = kind in ("time", "returned") or bool(of and VERSION in of.lower())
    has_days = any(isinstance(one, Came) or _said(one, "unit") for one in chosen)
    if says_when and has_days:
        return False
    if of is None:
        return True
    said = [one.property for one in chosen if isinstance(one, Is)]
    said += [name for one in chosen for name in _said(one, "property")]
    return of not in said and not any(
        _go_together(kinds.get(name), kinds.get(of)) for name in said
    )


def _said(choice: Stitch, kind: str) -> list[str]:
    """The words of this kind in the question of an analysis."""
    if not isinstance(choice, Behind):
        return []
    words = ANALYSES[choice.analysis].words
    return [choice.words.get(name, "") for name in words if words[name].kind == kind]


def _go_together(kind: str | None, of: str | None) -> bool:
    """A country and its time zone, a system and its browser."""
    return kind == of and kind not in (None, "other")


def _lead(
    row: Counted, people: int, others: int, split: Stitch | None, category: str | None
) -> float:
    share = row.people / people if people else 0
    if row.people < ENOUGH:
        return 0
    if row.ends:
        return share if share >= MANY else 0
    if not others or row.others is None:
        return 0
    if row.value is None and category != NOWHERE:
        return 0
    if share == 1 and isinstance(split, Did | Behind) and not split.no:
        return 0  # the choice itself says it: every such event has this value
    usual = row.others / others
    all_who_have = row.people + row.others
    sure = strength(people, row.people, people + others, all_who_have) > SURE
    return _between(usual, share) if share - usual >= FAR and sure else 0


def _between(one: float, other: float) -> float:
    """How far apart two shares are (Cohen's h).

    18% is further from 4% than 82% from 67%.
    """
    return 2 * (asin(sqrt(other)) - asin(sqrt(one)))

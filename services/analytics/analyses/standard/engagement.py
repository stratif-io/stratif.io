"""How much people do: a single thing, more of them, or something again another day."""

from collections.abc import Callable, Iterator, Sequence
from typing import Literal, NamedTuple

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import EVENT_NAME, Asked
from services.analytics.analyses.chance import Compared, differences, is_enough
from services.analytics.analyses.words import (
    Property,
    counted,
    named,
    people,
    percent,
)

MOST = 50  # groups in the answer
SEEN = 0.05  # of the people: less than that is too few of the hundred beads
ONCE, MORE = "did a single thing", "did more than one thing"
ONE_DAY, BACK = "did more on one day", "came back on another day"


class Group(NamedTuple):
    """Those whose first event has the same source, the same country..."""

    value: str | None
    people: int
    once: int
    back: int

    @property
    def more(self) -> int:
        return self.people - self.once


class Apart(NamedTuple):
    """What a group does much more than the others, or much less."""

    certain: float
    # Of its people, then of the others. Two groups are as far from each other: the one
    # that does more is told.
    share: float
    usual: float
    did: str
    group: Group


def steps(asked: Asked) -> str:
    """The conditions choose the people, then all that they did counts.

    Many tools only give the source of a visit to its first event: with a condition on it,
    everybody would seem to have done a single thing.
    """
    value, day = asked.property_of("by"), asked.db.first_day("day", "timestamp")
    return f"""
        seen AS (
            SELECT
                user_id,
                {value} AS place,
                CASE WHEN {asked.fits} THEN 1 ELSE 0 END AS fits,
                ROW_NUMBER() OVER (
                    PARTITION BY user_id
                    ORDER BY
                        CASE WHEN {asked.fits} THEN 0 ELSE 1 END,
                        timestamp,
                        CASE WHEN {value} IS NULL THEN 1 ELSE 0 END,
                        {value}
                ) AS turn,
                COUNT(*) OVER (PARTITION BY user_id) AS times,
                MIN({day}) OVER (PARTITION BY user_id) AS first_day,
                MAX({day}) OVER (PARTITION BY user_id) AS last_day
            FROM {asked.events}
            WHERE {asked.in_period} AND user_id IS NOT NULL
        ),
        each_person AS (
            SELECT
                user_id,
                place,
                CASE
                    WHEN times = 1 THEN 'once'
                    WHEN last_day > first_day THEN 'back'
                    ELSE 'one day'
                END AS did
            FROM seen
            WHERE turn = 1 AND fits = 1
        )
    """


def sql(asked: Asked) -> str:
    once, back = (
        f"SUM(CASE WHEN did = '{did}' THEN 1 ELSE 0 END)" for did in ("once", "back")
    )
    return f"""
        SELECT
            place,
            COUNT(*) AS people,
            {once} AS once,
            {back} AS back,
            COUNT(*) OVER () AS places,
            SUM(COUNT(*)) OVER () AS all_people,
            SUM({once}) OVER () AS all_once,
            SUM({back}) OVER () AS all_back
        FROM each_person
        GROUP BY place
        ORDER BY people DESC, CASE WHEN place IS NULL THEN 1 ELSE 0 END, place
        LIMIT {MOST}
    """


def those_who(
    did: Literal["once", "one day", "back"] | None = None,
) -> Callable[[Asked, str | None], str]:
    """The people of a group, or only some of them."""

    def sql(asked: Asked, value: str | None) -> str:
        is_there = f"place = {asked.value(value)}" if value else "place IS NULL"
        only = f"AND did = '{did}'" if did else ""
        return f"SELECT user_id FROM each_person WHERE {is_there} {only}"

    return sql


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    by = asked.words["by"] or ""
    label = "first event" if by == EVENT_NAME else by.replace("_", " ")
    groups = [Group(value, *map(int, counts[:3])) for value, *counts in rows]
    number, *totals = map(int, rows[0][4:])
    everybody = Group(None, *totals)

    if apart := max(_all_apart(groups, everybody), default=None):
        share, usual = percent(apart.share, 1), percent(apart.usual, 1)
        who = _said(apart.group.value, by, label)
        title = f"{share} of people {who} {apart.did}, against {usual} of the others"
    else:
        title = _alike(groups, everybody.people, label)

    # In people: a share is rounded alone, and the hundred beads are rounded together.
    once, back = (f"{n:,}" if n else "none" for n in (everybody.once, everybody.back))
    if others := number - len(groups):
        shown = [sum(one[at] for one in groups) for at in (1, 2, 3)]
        rest = [all - some for all, some in zip(totals, shown, strict=True)]
        groups.append(Group(counted(others, "other"), *rest))
    return Answer(
        title=title,
        detail=f"Out of {people(everybody.people)}, {once} {ONCE} and {back} {BACK}.",
        columns=[
            Column(label, "text"),
            Column("People"),
            *(Column(did.capitalize()) for did in (ONCE, ONE_DAY, BACK)),
            Column(f"Share who {MORE}", "percent"),
            Column("Share who came back", "percent"),
        ],
        rows=[
            [
                *(one.value, one.people, one.once, one.more - one.back, one.back),
                *(one.more / one.people, one.back / one.people),
            ]
            for one in groups
        ],
        has_rest=others > 0,
    )


def _said(value: str | None, by: str, label: str) -> str:
    if value is None:
        return f"with no known {label}"
    return (
        f"who start with {named(value)}"
        if by == EVENT_NAME
        else f"with {label} {value}"
    )


def _alike(groups: Sequence[Group], everybody: int, label: str) -> str:
    """No group is far from the others, when some could be compared."""
    if any(
        _is_seen(one, everybody) and is_enough(one.people, everybody) for one in groups
    ):
        return f"People do about as much whatever their {label}"
    value, people, *_ = groups[0]
    if people / everybody < SEEN and is_enough(people, everybody):
        return f"Every {label} has less than {percent(SEEN, 1)} of the people"
    if people / everybody <= 1 - SEEN:
        return f"Too few people to compare by {label}"
    is_all = people == everybody
    if not value:
        return f"The first event of {'people' if is_all else 'almost everybody'} has no {label}"
    return (
        f"{'Everybody' if is_all else 'Almost everybody'} has the same {label}: {value}"
    )


def _is_seen(group: Group, everybody: int) -> bool:
    return SEEN <= group.people / everybody <= 1 - SEEN


def _all_apart(groups: Sequence[Group], everybody: Group) -> Iterator[Apart]:
    """What cannot be chance, and is worth telling."""
    looks = [
        (did, group, Compared(group.people, here, everybody.people, all))
        for group in groups
        if _is_seen(group, everybody.people)
        for did, here, all in (
            (MORE, group.more, everybody.more),
            (BACK, group.back, everybody.back),
        )
    ]
    far = differences([one for *_, one in looks])
    for (did, group, one), certain in zip(looks, far, strict=True):
        if certain:
            yield Apart(certain, one.share, one.share_of_others, did, group)


ANALYSIS = Analysis(
    section="Audience",
    name="Engagement",
    question="Do people do more than one thing, and come back, by {by}",
    words={"by": Property(categories=("marketing", "geography", "device"))},
    steps=steps,
    sql=sql,
    answer=answer,
    people={
        "People": People("first came {row}", those_who()),
        ONCE.capitalize(): People(f"first came {{row}} and {ONCE}", those_who("once")),
        ONE_DAY.capitalize(): People(
            f"first came {{row}} and {ONE_DAY}", those_who("one day")
        ),
        BACK.capitalize(): People(f"first came {{row}} and {BACK}", those_who("back")),
    },
    figure="beads",
    icon="M12 12h.01M12 6h.01M17 9h.01M17 15h.01M12 18h.01M7 15h.01M7 9h.01",
)

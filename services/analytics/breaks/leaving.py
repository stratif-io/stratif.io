"""People who came every week, and who no longer come: a client, a country."""

from collections import Counter
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from statistics import fmean, median

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.chance import strength
from services.analytics.breaks.counts import Group
from services.analytics.breaks.weeks import DAY, WEEK, Weeks
from services.analytics.services.validators import interpolate_sql

CHECKED = 6  # groups, those that lose the most people first
# How many weeks say what is usual, how many of them are needed, and how many people
# come in each one.
USUAL, NEEDED, MANY = 8, 6, 5
# Those who come are at most this share of what they were, whatever the others do.
FEWER = 0.6
# Nobody has seen them for this many weeks: many people take two weeks off. They came in
# the weeks before it started.
AWAY, CAME = 3, 4
# At most this share of the usual ones still comes. Usual is what these people did, just
# as long before, and what the others do.
LESS = 0.75
# In standard deviations, next to the others and to their own past.
CERTAIN, CERTAIN_BEFORE = 4, 3
# Two numbers of people are about the same when one is at least this share of the other.
ABOUT = 0.85


@dataclass(frozen=True)
class Loss:
    """A group that people leave: how many came each week, and how many still do."""

    group: tuple[str, str]
    week: int
    usual: float
    still: int

    @property
    def lost(self) -> float:
        return self.usual - self.still


def who_leaves(
    asked: Asked, weeks: Weeks, people: Mapping[Group, Sequence[int]]
) -> Iterator[dict | None]:
    """The most people first, or ``None`` for each group that has not left after all."""
    losses = []
    for group, those in people.items():
        others = [all_ - some for all_, some in zip(people[None], those, strict=True)]
        if group and (week := left_since(those, others)):
            losses.append(Loss(group, week, _usual(those, week), those[-1]))
    values = Counter(group[0] for group in people if group)
    told: list[dict] = []
    for loss in by_name(losses, values)[:CHECKED]:
        left = Left(weeks, loss.week, loss.group, people[loss.group])
        one = _checked(asked, left, told)
        if one:
            told.append(one["group"])
        yield one


def by_name(losses: Sequence[Loss], values: Mapping[str, int]) -> list[Loss]:
    """The most people first, each time under the name that says best who they are.

    A client who leaves takes a part of its country along. Of the groups that lose about
    as many people, the smallest ones are only made of them. Of these, the best name is
    the one of the property with the most ``values``: a client, and not its trade.
    """
    rest, found = list(losses), []
    while rest:
        most = max(loss.lost for loss in rest)
        alike = [loss for loss in rest if loss.lost >= ABOUT * most]
        least = min(loss.usual for loss in alike)
        named = [loss for loss in alike if ABOUT * loss.usual <= least]
        best = max(named, key=lambda loss: (values[loss.group[0]], loss.lost))
        rest.remove(best)
        found.append(best)
    return found


def left_since(people: Sequence[int], others: Sequence[int]) -> int | None:
    """The week since which fewer people of a group come, while the others still do."""
    if max(people) < MANY or people[-1] > FEWER * max(people):
        return None
    parts = [those / max(rest, 1) for those, rest in zip(people, others, strict=True)]
    cuts = [
        (_moves(parts[:week]) + _moves(parts[week:]), week)
        for week in range(NEEDED, len(parts) - AWAY + 1)
        if fmean(parts[week:]) < fmean(parts[:week])
    ]
    if not cuts:
        return None
    _, week = min(cuts)
    level = _usual(people, week)
    if level < MANY or people[-1] > FEWER * level:
        return None
    # One of these weeks can have been as low: they were on holiday.
    before = sorted(parts[max(0, week - USUAL) : week])
    return week if max(parts[week:]) < before[1] else None


def _usual(people: Sequence[int], week: int) -> float:
    """How many came each week, before this one."""
    return median(people[max(0, week - USUAL) : week])


def _moves(parts: Sequence[float]) -> float:
    """How far these numbers are from being all the same."""
    middle = fmean(parts)
    return sum((part - middle) ** 2 for part in parts)


@dataclass(frozen=True)
class Left:
    """Some people, and the week since which they leave."""

    weeks: Weeks
    week: int
    group: tuple[str, str]
    people: Sequence[int]

    @property
    def since(self) -> date:
        return self.weeks.start(self.week)

    @property
    def came(self) -> tuple[date, date]:
        return self.since - CAME * WEEK, self.since - DAY

    @property
    def away(self) -> tuple[date, date]:
        return self.weeks.last - AWAY * WEEK + DAY, self.weeks.last

    @property
    def before(self) -> Iterator[tuple[date, date]]:
        """The same days, as long before as it has lasted since."""
        long = self.weeks.last + DAY - self.since
        for first, last in (self.came, self.away):
            yield first - long, last - long


@dataclass(frozen=True)
class Seen:
    """People who came, and how many of them nobody has seen for weeks."""

    people: int
    gone: int

    @property
    def still(self) -> float:
        return 1 - self.gone / self.people

    def apart(self, other: "Seen") -> float:
        """How much more often they are gone, in standard deviations.

        As if one of them still came: in a small group, a single person says little.
        """
        gone, everybody = max(self.gone - 1, 0), self.people + other.people
        return strength(self.people, gone, everybody, gone + other.gone)


def have_left(now: Seen, before: Seen, others: Seen) -> bool:
    """Whether they are gone more often than they were before, and than the others are."""
    return (
        min(now.people, before.people, others.people) >= MANY
        and now.apart(others) >= CERTAIN
        and now.apart(before) >= CERTAIN_BEFORE
        and now.still <= LESS * min(others.still, before.still)
    )


def _checked(asked: Asked, left: Left, told: Sequence[dict]) -> dict | None:
    """Person by person: did they leave, or do they only come from somewhere else?"""
    query, values = asked.query(_sql(asked, left, told))
    rows = [
        (when, bool(int(is_in)), bool(int(is_told)), int(people), int(gone))
        for when, is_in, is_told, people, gone in asked.db.execute(query, values)
    ]

    def seen(when: str, *, inside: bool, told: bool = False) -> Seen:
        """Those of a group that is already told are the reason of nothing else."""
        those = [
            (people, gone)
            for at, is_in, is_told, people, gone in rows
            if at == when and is_in == inside and (told or not is_told)
        ]
        return Seen(sum(one for one, _ in those), sum(gone for _, gone in those))

    now, before = seen("now", inside=True), seen("before", inside=True)
    if not have_left(now, before, others=seen("now", inside=False)):
        return None
    everyone, rest = (seen("now", inside=one, told=True) for one in (True, False))
    return {
        "kind": "people",
        "group": dict([left.group]),
        "from": str(left.since),
        "to": str(left.weeks.last),
        "came": _days(left.came),
        "away": _days(left.away),
        "people": everyone.people,
        "gone": everyone.gone,
        "elsewhere": rest.gone / rest.people,
        "weeks": [
            {"from": str(start), "people": those}
            for start, those in zip(left.weeks.starts, left.people, strict=True)
        ],
        "sql": interpolate_sql(query, values),
    }


def _days(days: tuple[date, date]) -> dict[str, str]:
    first, last = days
    return {"from": str(first), "to": str(last)}


def _sql(asked: Asked, left: Left, told: Sequence[dict]) -> str:
    """One row for each person first, with what they did in each of these weeks."""

    def ever(condition: str) -> str:
        return f"MAX(CASE WHEN {condition} THEN 1 ELSE 0 END)"

    def is_in(groups: Sequence[dict[str, str]]) -> str:
        conditions = [
            f"{asked.text_of(name)} = {asked.value(value)}"
            for group in groups
            for name, value in group.items()
        ]
        return f"({' OR '.join(conditions)})" if conditions else "1 = 0"

    def between(days: tuple[date, date]) -> str:
        return asked.between(*map(str, days))

    came_before, away_before = left.before
    first, last = came_before[0], left.weeks.last
    mine = is_in([dict([left.group])])
    return f"""
        WITH each_person AS (
            SELECT
                user_id AS leave_person,
                {ever(between(left.came))} AS now_came,
                {ever(f"{between(left.came)} AND {mine}")} AS now_in,
                {ever(between(left.away))} AS now_still,
                {ever(between(came_before))} AS before_came,
                {ever(f"{between(came_before)} AND {mine}")} AS before_in,
                {ever(between(away_before))} AS before_still,
                {ever(f"{between(left.came)} AND {is_in(told)}")} AS leave_told
            FROM events
            WHERE {asked.between(str(first), str(last))}
                AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id
        )
        SELECT 'now', now_in, leave_told, COUNT(*), SUM(1 - now_still)
        FROM each_person
        WHERE now_came = 1
        GROUP BY now_in, leave_told
        UNION ALL
        SELECT 'before', before_in, leave_told, COUNT(*), SUM(1 - before_still)
        FROM each_person
        WHERE before_came = 1
        GROUP BY before_in, leave_told
    """

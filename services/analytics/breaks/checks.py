"""The exact numbers of a step, for the people of a group and for the others."""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from math import sqrt

from services.analytics.analyses.asked import ALWAYS, Asked
from services.analytics.analyses.chance import strength
from services.analytics.analyses.units import day_of
from services.analytics.breaks.falls import Days
from services.analytics.breaks.steps import Step
from services.analytics.breaks.tries import tries
from services.analytics.breaks.weeks import DAY, WEEK, Weeks
from services.analytics.services.validators import interpolate_sql

# Tries at least, to say what is usual.
ENOUGH = 20
# People do not all behave the same, even when they seem to.
LEAST_SPREAD = 0.01
# A value has the whole break when it has this share of what is lost, and when the others
# are back to this share of what is usual.
MOST_OF_IT, BACK = 0.85, 0.9
# In standard deviations: how much more of it the others end.
APART = 3

# How many times people started, and ended, for each value of a property.
Held = Mapping[tuple[str, str | None], tuple[int, int]]


@dataclass(frozen=True)
class Regulars:
    """Those who had already tried before: what each one ends now, and ended then."""

    people: int = 0
    now: float = 0
    before: float = 0


@dataclass(frozen=True)
class Side:
    """Some people, on some days."""

    people: int
    started: int
    ended: int
    # The share that each person ends: on average, and how much it varies.
    mean: float
    spread: float
    regulars: Regulars = Regulars()

    @property
    def share(self) -> float:
        return self.ended / self.started

    def under(self, other: "Side") -> float:
        """How much less each person ends, in standard deviations.

        Somebody who tries fifty times is one person, who can have a problem of their
        own. How much people vary is read among the others.
        """
        spread = max(other.spread, LEAST_SPREAD) * (1 / self.people + 1 / other.people)
        return (other.mean - self.mean) / sqrt(spread)


class Check:
    """Each time that somebody started a step, in the weeks that are read."""

    def __init__(
        self, asked: Asked, weeks: Weeks, step: Step, properties: Sequence[str]
    ):
        self.asked, self.weeks, self.step = asked, weeks, step
        self.properties = properties
        self.last = weeks.last
        # The last query, for whoever wants to see where a number comes from.
        self.sql = ""

    def _ask(self, properties: Iterable[str], sql: str) -> list[tuple]:
        """``sql`` reads the ``tries``, which have a column for each of the properties."""
        asked, weeks = self.asked, self.weeks
        columns = {self._column(name): asked.text_of(name) for name in properties}
        # What starts on the last day can end on the next one.
        read = asked.between(str(weeks.first), str(weeks.last + DAY))
        steps = tries(
            asked, self.step.start, self.step.end, columns, f"{read} AND {asked.fits}"
        )
        query, values = asked.query(f"WITH {steps}, {sql}")
        self.sql = interpolate_sql(query, values)
        return asked.db.execute(query, values)

    def _column(self, name: str) -> str:
        return f"value_{self.properties.index(name)}"

    @property
    def _in_time(self) -> str:
        first, last = map(self.asked.value, (str(self.weeks.first), str(self.last)))
        return f"try_day >= {first} AND try_day <= {last}"

    def _is_in(self, group: Mapping[str, str]) -> str:
        """SQL condition: the person who tries is in this group."""
        conditions = [
            f"{self._column(name)} = {self.asked.value(value)}"
            for name, value in group.items()
        ]
        return " AND ".join(conditions) or ALWAYS

    def each_day(self, group: Mapping[str, str]) -> tuple[Days, Days]:
        """The people of a group, then the others, until the ``last`` day that is known."""
        rows = self._ask(
            group,
            f"""
            sided AS (
                SELECT
                    try_day, try_done,
                    CASE WHEN {self._is_in(group)} THEN 1 ELSE 0 END AS side_here
                FROM tries
                WHERE {self._in_time}
            )
            SELECT side_here, try_day, COUNT(*), SUM(try_done)
            FROM sided
            GROUP BY side_here, try_day
            """,
        )
        found = [
            (bool(int(is_here)), day_of(day), (int(started), int(ended)))
            for is_here, day, started, ended in rows
        ]
        done = [day for _, day, (_, ended) in found if ended]
        self.last = last_loaded(done, self.last)
        here, others = (
            {
                day: counts
                for is_here, day, counts in found
                if is_here == side and day <= self.last
            }
            for side in (True, False)
        )
        return here, others

    def sides(
        self, group: Mapping[str, str], since: date
    ) -> dict[tuple[bool, bool], Side]:
        """Whether they are in the group, and whether it is since this day."""
        rows = self._ask(
            group,
            f"""
            sided AS (
                SELECT
                    try_person, try_done,
                    CASE WHEN {self._is_in(group)} THEN 1 ELSE 0 END AS side_here,
                    CASE WHEN try_day >= {self.asked.value(str(since))}
                        THEN 1 ELSE 0 END AS side_since
                FROM tries
                WHERE {self._in_time}
            ),
            each_person AS (
                SELECT
                    side_here, side_since, try_person,
                    COUNT(*) AS side_started,
                    SUM(try_done) AS side_ended,
                    1.0 * SUM(try_done) / COUNT(*) AS side_share
                FROM sided
                GROUP BY side_here, side_since, try_person
            ),
            with_past AS (
                SELECT
                    side_here, side_since, side_started, side_ended, side_share,
                    SUM(CASE WHEN side_since = 0 THEN side_started ELSE 0 END)
                        OVER (PARTITION BY try_person) AS past_started,
                    SUM(CASE WHEN side_since = 0 THEN side_ended ELSE 0 END)
                        OVER (PARTITION BY try_person) AS past_ended
                FROM each_person
            )
            SELECT
                side_here, side_since, COUNT(*), SUM(side_started), SUM(side_ended),
                AVG(side_share), AVG(side_share * side_share),
                SUM(CASE WHEN past_started > 0 THEN 1 ELSE 0 END),
                COALESCE(AVG(CASE WHEN past_started > 0 THEN side_share END), 0),
                COALESCE(AVG(1.0 * past_ended / NULLIF(past_started, 0)), 0)
            FROM with_past
            GROUP BY side_here, side_since
            """,
        )
        return {
            (bool(int(here)), bool(int(is_since))): _side(*map(float, numbers))
            for here, is_since, *numbers in rows
        }

    def holder(
        self, group: Mapping[str, str], since: date, usual: float
    ) -> dict[str, str]:
        """The value of another property that has the whole break, or nothing."""
        others = [name for name in self.properties if name not in group]
        if not others:
            return {}
        kinds = " UNION ALL ".join(f"SELECT {at} AS kind" for at in range(len(others)))
        cases = " ".join(
            f"WHEN kind = {at} THEN {self._column(name)}"
            for at, name in enumerate(others)
        )
        rows = self._ask(
            self.properties,
            f"""
            held AS (
                SELECT kind, try_done, CASE {cases} END AS held_value
                FROM tries CROSS JOIN ({kinds}) AS kinds
                WHERE {self._is_in(group)} AND {self._in_time}
                    AND try_day >= {self.asked.value(str(since))}
            )
            SELECT kind, held_value, COUNT(*), SUM(try_done)
            FROM held
            GROUP BY kind, held_value
            """,
        )
        held: Held = {
            (others[int(at)], value): (int(started), int(ended))
            for at, value, started, ended in rows
        }
        found = that_holds(held, usual)
        return dict([found]) if found else {}


def _side(
    people: float,
    started: float,
    ended: float,
    mean: float,
    squares: float,
    *regulars: float,
) -> Side:
    known, now, before = regulars
    spread = squares - mean**2
    return Side(
        int(people),
        int(started),
        int(ended),
        mean,
        spread,
        Regulars(int(known), now, before),
    )


def last_loaded(done: Iterable[date], last: date) -> date:
    """The last of these days when somebody ended a step, or this one if it is far.

    What people end can be loaded after what they start: the orders of yesterday come
    tonight. When nobody has ended it for a week, it is no longer late.
    """
    ended = max(done, default=last)
    return ended if last - ended < WEEK else last


def that_holds(held: Held, usual: float) -> tuple[str, str] | None:
    """The value without which people end as much as usual: the worst, if many do.

    Every property is about the same tries, so one of them has their number.
    """
    one = next(iter(held))[0]
    started = sum(tries for (name, _), (tries, _) in held.items() if name == one)
    ended = sum(done for (name, _), (_, done) in held.items() if name == one)
    lost = usual * started - ended

    def has_it(tries: int, done: int) -> bool:
        rest, rest_done = started - tries, ended - done
        return (
            usual * tries - done >= MOST_OF_IT * lost
            and rest >= ENOUGH
            and rest_done >= BACK * usual * rest
            and strength(rest, rest_done, started, ended) >= APART
        )

    holders: dict[tuple[str, str], float] = {
        (name, value): done / tries
        for (name, value), (tries, done) in held.items()
        if value is not None and has_it(tries, done)
    }
    return min(holders, key=lambda one: holders[one], default=None)

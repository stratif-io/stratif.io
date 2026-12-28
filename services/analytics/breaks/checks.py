"""The exact numbers of a step, for the people of a group and for the others."""

from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from math import sqrt

from services.analytics.analyses.asked import ALWAYS, Asked
from services.analytics.analyses.chance import strength
from services.analytics.analyses.units import day_of
from services.analytics.breaks.counts import Counts
from services.analytics.breaks.falls import BEFORE, Days
from services.analytics.breaks.steps import Step
from services.analytics.breaks.weeks import DAY, WEEK, Weeks
from services.analytics.services.validators import interpolate_sql

# Tries at least, to say what is usual.
ENOUGH = 20
# Under this part of what everybody tried before, a group was nearly nobody.
NEARLY_NONE = 0.1
# People do not all behave the same, even when they seem to.
LEAST_SPREAD = 0.01
# A value has the whole break when it has this share of what is lost, and when the others
# are back to this share of what is usual for them.
MOST_OF_IT, BACK = 0.85, 0.9
# In standard deviations: how much more of it the others end.
APART = 3
# The same, for how many times it is ended: a few times less can be chance.
SURE = 2
# When this part of the people who try since then had tried before, they say whether
# anything changed. The others can be another public.
REGULAR = 1 / 4
# A property starts to be written when so many more of the others have a value, as a share
# of them. With more values than this, it does not say who people are.
NAMED, VALUES = 0.2, 30


@dataclass(frozen=True)
class Tries:
    """How many times something is started, and ended."""

    started: int = 0
    ended: int = 0

    def __add__(self, other: "Tries") -> "Tries":
        return Tries(self.started + other.started, self.ended + other.ended)

    def __sub__(self, other: "Tries") -> "Tries":
        return Tries(self.started - other.started, self.ended - other.ended)

    @property
    def share(self) -> float:
        return self.ended / self.started

    @property
    def is_known(self) -> bool:
        return self.started >= ENOUGH


@dataclass(frozen=True)
class Part:
    """The tries of some people, before a day and since."""

    before: Tries = Tries()
    since: Tries = Tries()
    # How many times they started it in the weeks just before. What is older says nothing
    # of how many people come.
    lately: int = 0

    def __add__(self, other: "Part") -> "Part":
        return Part(
            self.before + other.before,
            self.since + other.since,
            self.lately + other.lately,
        )

    def __sub__(self, other: "Part") -> "Part":
        return Part(
            self.before - other.before,
            self.since - other.since,
            self.lately - other.lately,
        )


# Those of each value of some properties.
Parts = Mapping[tuple[str, str | None], Part]


def has_habits(these: Part, everybody: Part) -> bool:
    """Whether a group tried enough, before a day, to say what is usual for its people.

    What nearly nobody did says nothing of those who come now. A version can be broken
    from its first day, before the fall of everybody shows.
    """
    return these.before.started >= max(ENOUGH, NEARLY_NONE * everybody.before.started)


def is_new_name(others: Part, nameless: Part) -> bool:
    """Whether a property starts to be written, next to those who do not have its value.

    Since a new version, everybody orders less, and it says how they pay. Those who pay by
    transfer ordered less before too: nobody knew who they were. ``nameless`` are the ones
    of whom it says nothing: most people can come directly, before a day and since.
    """
    if not (others.before.started and others.since.started):
        return False
    was = nameless.before.started / others.before.started
    return was - nameless.since.started / others.since.started > NAMED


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
        self,
        asked: Asked,
        weeks: Weeks,
        step: Step,
        properties: Sequence[str],
        groups: Sequence[str],
    ):
        self.asked, self.weeks, self.step = asked, weeks, step
        # All that is known of a try, then what makes groups of people.
        self.properties, self.groups = properties, groups
        self.last = weeks.last
        # The last query, for whoever wants to see where a number comes from.
        self.sql = ""
        # Nothing is asked twice: a warehouse can be slow, or paid by the query.
        self._answers: dict[str, list[tuple]] = {}

    def said(self, group: Mapping[str, str], since: date, now: Side) -> dict:
        """What is told of any step: whose, since when, and how many end it now."""
        return {
            **self.step.said,
            "group": group,
            "from": str(since),
            "to": str(self.last),
            "people": now.people,
            "share": now.share,
            "sql": self.sql,
        }

    def by_week(self, since: date, **days: Days) -> list[dict]:
        """What is ended of what starts, for each of these people, week after week."""
        shares = [each_week(those, self.weeks, since) for those in days.values()]
        return [
            {"from": str(start), **dict(zip(days, each, strict=True))}
            for start, *each in zip(self.weeks.starts, *shares, strict=True)
        ]

    def _ask(self, properties: Iterable[str], sql: str) -> list[tuple]:
        """``sql`` reads the ``tries``, which have a column for each of the properties."""
        asked = self.asked
        columns = {self._column(name): asked.text_of(name) for name in properties}
        steps = self.step.tries(asked, self.weeks, columns)
        query, values = asked.query(f"WITH {steps}, {sql}")
        self.sql = interpolate_sql(query, values)
        if self.sql not in self._answers:
            self._answers[self.sql] = asked.db.execute(query, values)
        return self._answers[self.sql]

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
                    CASE WHEN try_day >= {self._day(since)} THEN 1 ELSE 0 END
                        AS side_since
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
        others = [name for name in self.groups if name not in group]
        if not others:
            return {}
        found = that_holds(self._parts(others, since, group), usual)
        return dict([found]) if found else {}

    def parts(self, since: date) -> Parts:
        """Who tries, before this day and since, by each property that says it."""
        names = self._with_few_values()
        return self._parts(names, since, {}) if names else {}

    def _parts(
        self, names: Sequence[str], since: date, group: Mapping[str, str]
    ) -> Parts:
        """The tries of the people of a group, by each of these properties."""
        kinds, value = self._each(names)
        rows = self._ask(
            [*names, *group],
            f"""
            sided AS (
                SELECT
                    kind, try_done, {value} AS side_value,
                    CASE
                        WHEN try_day >= {self._day(since)} THEN 2
                        WHEN try_day >= {self._day(since - BEFORE * WEEK)} THEN 1
                        ELSE 0
                    END AS side_when
                FROM tries CROSS JOIN {kinds}
                WHERE {self._is_in(group)} AND {self._in_time}
            )
            SELECT kind, side_value, side_when, COUNT(*), SUM(try_done)
            FROM sided
            GROUP BY kind, side_value, side_when
            """,
        )
        parts: dict[tuple[str, str | None], Part] = defaultdict(Part)
        for at, its_value, when, started, ended in rows:
            tries = Tries(int(started), int(ended))
            older, lately = Part(before=tries), Part(before=tries, lately=tries.started)
            part = (older, lately, Part(since=tries))[int(when)]
            parts[names[int(at)], its_value] += part
        return parts

    def _with_few_values(self) -> list[str]:
        """The properties that can say who people are: not a price, nor a page."""
        if not self.properties:
            return []
        columns = [self._column(name) for name in self.properties]
        counts = ", ".join(f"COUNT(DISTINCT {column})" for column in columns)
        [numbers] = self._ask(
            self.properties,
            f"""
            sided AS (
                SELECT {", ".join(columns)} FROM tries WHERE {self._in_time}
            )
            SELECT {counts} FROM sided
            """,
        )
        return [
            name
            for name, values in zip(self.properties, numbers, strict=True)
            if int(values) <= VALUES
        ]

    def _each(self, names: Sequence[str]) -> tuple[str, str]:
        """SQL that reads a try once for each property: the kinds, and the value of one."""
        kinds = " UNION ALL ".join(f"SELECT {at} AS kind" for at in range(len(names)))
        cases = " ".join(
            f"WHEN kind = {at} THEN {self._column(name)}"
            for at, name in enumerate(names)
        )
        return f"({kinds}) AS kinds", f"CASE {cases} END"

    def _day(self, day: date) -> str:
        return self.asked.value(str(day))


@dataclass(frozen=True)
class Look:
    """Some steps, how many times each group did them, and how to check one."""

    counts: Counts
    steps: Sequence[Step]
    check: Callable[[Step], Check]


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


def each_week(days: Days, weeks: Weeks, since: date) -> list[float | None]:
    """What is ended of what starts, week after week.

    A few tries say nothing: they are read with those of the nearest weeks, on the same
    side of the break. The week of the break only has the days that follow it.
    """
    broken = weeks.of_day(since)
    tries = [[0, 0] for _ in range(weeks.count)]
    for day, counts in days.items():
        week = weeks.of_day(day)
        if day >= since or week < broken:
            for at, number in enumerate(counts):
                tries[week][at] += number

    def share(week: int) -> float | None:
        side = range(broken, weeks.count) if week >= broken else range(broken)
        started = ended = 0
        for near in sorted(side, key=lambda other: abs(other - week)):
            if started < ENOUGH:
                started, ended = started + tries[near][0], ended + tries[near][1]
        return ended / started if tries[week][0] else None

    return [share(week) for week in range(weeks.count)]


def growth_of(here: Days, others: Days, since: date, last: date) -> tuple[float, float]:
    """How many times more than expected they end it since this day, and how surely.

    It would move as it does for the others, next to the four weeks before: a sale, a
    holiday. With almost nobody else, a day would be like another. How surely is in
    standard deviations.
    """
    first = since - BEFORE * WEEK

    def ends(days: Days) -> tuple[int, int]:
        """In these weeks, and since then."""
        before = sum(done for day, (_, done) in days.items() if first <= day < since)
        return before, sum(done for day, (_, done) in days.items() if day >= since)

    before, now = ends(here)
    others_before, others_now = ends(others)
    if others_before < ENOUGH:
        # Chance has no part in how many days there are: as if it had been counted often.
        days = (since - first).days, (last - since + DAY).days
        others_before, others_now = (10**6 * long for long in days)
    expected = before * others_now / others_before
    surely = strength(
        before + now,
        now,
        before + now + others_before + others_now,
        now + others_now,
    )
    return now / expected if expected else 1, surely


def last_loaded(done: Iterable[date], last: date) -> date:
    """The last of these days when somebody ended a step, or this one if it is far.

    What people end can be loaded after what they start: the orders of yesterday come
    tonight. When nobody has ended it for a week, it is no longer late.
    """
    ended = max(done, default=last)
    return ended if last - ended < WEEK else last


def that_holds(parts: Parts, usual: float) -> tuple[str, str] | None:
    """The value without which people end as much as usual: the worst, if many do.

    Usual is what the same people did before: some never ended it much. ``usual`` is the
    one of everybody here, for a value that nearly nobody had, such as a new version. Every
    property is about the same tries, so one of them has their number.
    """
    one = next(iter(parts))[0]
    everybody = sum((part for (name, _), part in parts.items() if name == one), Part())

    def lost(part: Part, share: float) -> float:
        return share * part.since.started - part.since.ended

    def has_it(name: str, part: Part) -> bool:
        rest = everybody - part
        now, all_now = rest.since, everybody.since
        its_usual = part.before.share if has_habits(part, everybody) else usual
        their_usual = rest.before.share if rest.before.is_known else usual
        return (
            now.is_known
            and lost(part, its_usual) >= MOST_OF_IT * lost(everybody, usual)
            and now.share >= BACK * their_usual
            and strength(now.started, now.ended, all_now.started, all_now.ended)
            >= APART
            and not is_new_name(rest, parts.get((name, None), Part()))
        )

    holders = [
        (part.since.share, (name, value))
        for (name, value), part in parts.items()
        if value is not None and part.since.started and has_it(name, part)
    ]
    return min(holders)[1] if holders else None

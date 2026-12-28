"""What happened in a period: the moments to tell, and the days of the people of each.

The number of a moment is the one of a thread, where the next click goes on.
"""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from statistics import fmean, median

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of, last_day, next_unit, start_of
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql
from services.analytics.threads.looks import Period
from services.analytics.threads.moments import (
    Change,
    Moment,
    Part,
    changes,
    moments,
)

MOST = 50  # events, the most common first
# A day is worth telling with this many people, this share of those of its week or month,
# and this many times more than any other day of it. Or than the same day of other weeks.
ENOUGH, SHARE, TIMES = 10, 0.25, 2
# Where this many people usually come, this many times fewer is no quiet day: the place was
# closed, or nothing was recorded.
MANY, FEWER = 20, 3
# Changes of habit to look at, the largest first. Those who arrive, or the others, make at
# least this share of one: it is not only that more people arrive, or fewer.
TRIED, MADE = 3, 0.5


@dataclass
class Counts:
    """How many people came, in all, in each part and in each day."""

    everybody: int = 0
    parts: dict[date, int] = field(default_factory=dict)
    days: dict[date, int] = field(default_factory=dict)
    # How many did each thing, in each part.
    events: dict[str, dict[date, int]] = field(default_factory=dict)


class Story:
    """A period, cut in days, weeks or months."""

    def __init__(
        self, period: Period, first: date, last: date, known: tuple[date, date]
    ):
        self.period = period
        # The days of the first event and of the last one, in the period or not.
        self.oldest, self.newest = known
        # The first event when there is none before, and the last day that is known.
        self.first, self.last = first, last
        days = (last - first).days + 1
        self.unit = "month" if days > 200 else "week" if days >= 28 else "day"
        self.starts = list(self._starts())
        # Today is in the last part, which is not over.
        is_open = not period.end or period.end >= date.today()
        self.runs = is_open and last_day(self.unit, self.starts[-1]) >= date.today()

    def _starts(self) -> Iterator[date]:
        day = start_of(self.unit, self.first)
        while day <= self.last:
            yield day
            day = next_unit(self.unit, day)

    def parts(self, came: Mapping[date, int]) -> list[Part]:
        """How many people came in each one, and whether it is whole."""
        parts = [
            Part(
                came.get(day, 0),
                whole=self.first <= day and last_day(self.unit, day) <= self.last,
            )
            for day in self.starts
        ]
        if self.runs:
            parts[-1] = Part(parts[-1].people, whole=False)
        return parts

    def days(self, first: int, last: int | None = None) -> dict[str, str]:
        """The days of a part, or from a part to another, as a stitch has them."""
        start = self.period.part(self.unit, self.starts[first])
        end = self.period.part(self.unit, self.starts[first if last is None else last])
        return {"from": start["from"], "to": end["to"]}


def tell(
    db: AnalyticsDatabase,
    start_date: str | None,
    end_date: str | None,
    filters: Mapping[str, str | None],
) -> dict:
    """The story of a period, and what people do more or less than before."""
    asked = Asked(db, {}, start_date, end_date, filters)
    period = Period.of(start_date, end_date, [])
    known = asked.known_days()
    if not known:
        return _nothing()
    oldest, newest = known
    is_start = not period.start or oldest >= period.start
    first = oldest if is_start else period.start or oldest
    last = min(period.end or newest, date.today())
    if first > last:
        return _nothing()

    story = Story(period, first, last, known)
    asked.unit = story.unit
    query, values = asked.query(_sql(asked))
    counts = _read(db.execute(query, values))
    if not counts.everybody:
        return _nothing()
    parts = story.parts(counts.parts)
    found = moments(parts, unit=story.unit, starts=is_start, runs=story.runs)
    told = [_told(one, story, parts, counts.days) for one in found]
    # Who comes in two months is one person: the numbers of the parts do not add up.
    spread = [one for one in told if "each" in one]
    groups = [Group(one) for one in spread]
    habits = [
        Habit(change, story, len(parts))
        for change in _changes(story, parts, counts.events)[:TRIED]
    ]
    groups += [group for habit in habits for group in habit.groups]
    numbers, more = _count(asked, groups, end_date)
    each = iter(numbers)
    for one in spread:
        one["people"] = next(each)
    changed = [habit.told([next(each) for _ in habit.groups]) for habit in habits]
    return {
        "unit": story.unit,
        "days": {"from": str(first), "to": str(last)},
        "people": counts.everybody,
        "moments": told,
        "change": next(filter(None, changed), None),
        "sql": [interpolate_sql(query, values), *more],
    }


@dataclass(frozen=True)
class Group:
    """The people of some days, or only those who did something in them."""

    days: Mapping
    event: str | None = None
    # Only those who had never come before these days.
    arrive: bool = False


class Habit:
    """A change of habit, and the people of each side of it."""

    def __init__(self, change: Change, story: Story, parts: int):
        self.change = change
        self.since = story.days(change.since, parts - 1)
        self.before = story.days(0, change.since - 1)
        self.groups = [
            Group(days, event, arrive)
            for arrive in (False, True)
            for days in (self.since, self.before)
            for event in (change.event, None)
        ]

    def told(self, numbers: list[int]) -> dict | None:
        """The change with the numbers of its groups, when it is about what people do.

        Many things are done once, on arrival. When a smaller share of the people arrive, a
        smaller share of them do these things, and nobody has changed. Each part also counts
        its own people: in all, as many as before can have done it.
        """
        everybody, arrive = numbers[:4], numbers[4:]
        others = [one - new for one, new in zip(everybody, arrive, strict=True)]
        whole = _difference(*everybody)
        if not self.change.is_seen_in(whole):
            return None
        if max(_difference(*some) / whole for some in (arrive, others)) < MADE:
            return None
        did, came, did_before, came_before = everybody
        return {
            "event": self.change.event,
            **self.since,
            "is_new": self.change.is_new,
            "by_others": self.change.by_others,
            "people": did,
            "of": came,
            "before": {"people": did_before, "of": came_before},
        }


def _difference(did: int, came: int, did_before: int, came_before: int) -> float:
    """How much larger the share of those who did it is, or smaller."""
    if not came or not came_before:
        return 0
    return did / came - did_before / came_before


def _count(
    asked: Asked, groups: Sequence[Group], end_date: str | None
) -> tuple[list[int], list[str]]:
    """How many people there are in each group, and the query that says it."""
    if not groups:
        return [], []

    def is_in(group: Group) -> str:
        days = asked.between(group.days["from"], group.days["to"])
        did = f" AND event_name = {asked.value(group.event)}" if group.event else ""
        some = f"MAX(CASE WHEN {days}{did} THEN 1 ELSE 0 END)"
        if not group.arrive:
            return some
        arrived = asked.between(group.days["from"], None, "MIN(timestamp)")
        return f"CASE WHEN {arrived} THEN {some} ELSE 0 END"

    names = [f"group_{number}" for number in range(len(groups))]
    columns = ",\n                ".join(
        f"{is_in(group)} AS {name}" for group, name in zip(groups, names, strict=True)
    )
    # Who arrives is known from what comes before the period too.
    in_time = (
        asked.between(None, end_date)
        if any(group.arrive for group in groups)
        else asked.in_period
    )
    query, values = asked.query(f"""
        SELECT {", ".join(f"SUM({name})" for name in names)}
        FROM (
            SELECT
                {columns}
            FROM events
            WHERE {in_time} AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id
        ) AS each_person
    """)
    [numbers] = asked.db.execute(query, values)
    return [int(number) for number in numbers], [interpolate_sql(query, values)]


def _nothing() -> dict:
    story = {"unit": "day", "days": None, "people": 0}
    return {**story, "moments": [], "change": None}


def _sql(asked: Asked) -> str:
    """One row per person and thing first: a database counts rows faster than people."""
    part, day = (asked.db.as_text(name) for name in ("story_part", "story_day"))
    is_told = f"{asked.in_period} AND {asked.fits} AND user_id IS NOT NULL"
    return f"""
        WITH story_did AS (
            SELECT
                user_id AS story_person,
                {asked.unit_of_event} AS story_part,
                event_name AS story_event
            FROM events
            WHERE {is_told}
            GROUP BY user_id, {asked.unit_of_event}, event_name
        ),
        story_days AS (
            SELECT user_id AS story_person, DATE(timestamp) AS story_day
            FROM events
            WHERE {is_told}
            GROUP BY user_id, DATE(timestamp)
        ),
        story_people AS (
            SELECT story_person
            FROM story_did
            GROUP BY story_person
        ),
        story_common AS (
            SELECT story_event AS common_event, COUNT(*) AS common_people
            FROM story_did
            GROUP BY story_event
            ORDER BY common_people DESC, common_event
            LIMIT {MOST}
        )
        SELECT 'all' AS what, '' AS since, '' AS event, COUNT(*) AS people
        FROM story_people
        UNION ALL
        SELECT 'part', {part}, '', COUNT(*)
        FROM (
            SELECT story_person, story_part
            FROM story_did
            GROUP BY story_person, story_part
        ) AS came
        GROUP BY story_part
        UNION ALL
        SELECT 'day', {day}, '', COUNT(*)
        FROM story_days
        GROUP BY story_day
        UNION ALL
        SELECT 'event', {part}, story_event, COUNT(*)
        FROM story_did
        JOIN story_common ON story_event = common_event
        GROUP BY story_part, story_event
    """


def _read(rows: list[tuple]) -> Counts:
    counts = Counts()
    for what, since, event, number in rows:
        people = int(number)
        match what:
            case "all":
                counts.everybody = people
            case "part":
                counts.parts[day_of(since)] = people
            case "day":
                counts.days[day_of(since)] = people
            case "event":
                counts.events.setdefault(event, {})[day_of(since)] = people
    return counts


def _told(
    one: Moment, story: Story, parts: list[Part], days: Mapping[date, int]
) -> dict:
    """A moment with its days, and with the numbers that its sentence needs."""

    def part(at: int) -> dict:
        return {**story.days(at), "people": parts[at].people}

    told = {"kind": one.kind, **story.days(one.first, one.last)}
    match one.kind:
        case "quiet" | "steady":
            people = [part.people for part in parts[one.first : one.last + 1]]
            told["each"] = round(fmean(people))
            each_day = _each_day(told, days)
            # Nobody knows how these two started, or how they end.
            whole = {
                day: people
                for day, people in each_day.items()
                if story.oldest < day < story.newest
            }
            far = {"day": _busy_day(each_day), "empty_day": _empty_day(whole)}
            return told | {name: day for name, day in far.items() if day}
        case "climb" | "slide":
            return {**told, "first": part(one.first), "last": part(one.last)}
        case "start":
            told |= {"first_day": str(story.first), "is_record": one.is_record}
        case "now":
            told |= {"is_record": one.is_record}
    told["people"] = parts[one.first].people
    if one.before is not None:
        told["before"] = part(one.before)
    if one.until is not None:
        later = [part for part in parts[one.until + 1 :] if part.whole]
        told["until"] = story.days(one.until) if later else None
    if story.unit != "day" and (day := _day(told, days)):
        told["day"] = day
    return told


def _within(told: dict, days: Mapping[date, int]) -> dict[date, int]:
    """The days of a moment."""
    return {
        day: people
        for day, people in days.items()
        if told["from"] <= str(day) <= told["to"]
    }


def _each_day(told: dict, days: Mapping[date, int]) -> dict[date, int]:
    """The same, with those when nobody came."""
    first, last = day_of(told["from"]), day_of(told["to"])
    every = (first + timedelta(number) for number in range((last - first).days + 1))
    return {day: days.get(day, 0) for day in every}


def _busy_day(days: Mapping[date, int]) -> dict | None:
    """The busiest day of a steady time, when it is far above the same day of other weeks."""
    best = max(days, key=days.__getitem__)
    usual = _usual(best, days)
    if not usual or days[best] < max(ENOUGH, TIMES * usual):
        return None
    return {"from": str(best), "to": str(best), "people": days[best], "usual": usual}


def _empty_day(days: Mapping[date, int]) -> dict | None:
    """The day of a steady time that is the furthest below the same day of other weeks."""
    usual = {day: _usual(day, days) for day in days}
    empty = [day for day in days if usual[day] >= max(MANY, FEWER * days[day])]
    if not empty:
        return None
    day = min(empty, key=lambda one: days[one] / usual[one])
    return {"from": str(day), "to": str(day), "people": days[day], "usual": usual[day]}


def _usual(one: date, days: Mapping[date, int]) -> int:
    """How many people come on the same day of the other weeks."""
    others = [
        people
        for day, people in days.items()
        if day != one and day.weekday() == one.weekday()
    ]
    return round(median(others or [0]))


def _day(told: dict, days: Mapping[date, int]) -> dict | None:
    """The day that made most of a week or of a month."""
    those = _within(told, days)
    if [str(day) for day in those] == [told.get("first_day")]:
        return None  # it is all there is, and the first event has said it
    most, *others = sorted(those.values(), reverse=True) or [0]
    if most < max(ENOUGH, SHARE * told["people"], TIMES * max(others, default=0)):
        return None
    day = next(day for day, people in those.items() if people == most)
    is_record = most == max(days.values()) and len(those) < len(days)
    return {"from": str(day), "to": str(day), "people": most, "is_record": is_record}


def _changes(
    story: Story, parts: list[Part], events: Mapping[str, Mapping[date, int]]
) -> list[Change]:
    """What people do more than before, or less."""
    if story.unit == "day":  # days have their weekends
        return []
    done = {
        event: [people.get(day, 0) for day in story.starts]
        for event, people in events.items()
    }
    return changes([part.people for part in parts], done)

"""What happened in a period: the moments to tell, and the days of the people of each.

The number of a moment is the one of a thread, where the next click goes on.
"""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from statistics import fmean

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of, last_day, next_unit, start_of
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql
from services.analytics.threads.looks import Period
from services.analytics.threads.moments import (
    Change,
    Moment,
    Part,
    changed,
    moments,
)

MOST = 50  # events, the most common first
# A day is worth telling with this many people, this share of those of its week or month,
# and this many times more than any other day of it.
ENOUGH, SHARE, TIMES = 10, 0.25, 2


@dataclass
class Counts:
    """How many people came, in all, in each part and in each day."""

    everybody: int = 0
    # Those who have a single event.
    once: int = 0
    parts: dict[date, int] = field(default_factory=dict)
    days: dict[date, int] = field(default_factory=dict)
    # How many did each thing, in each part.
    events: dict[str, dict[date, int]] = field(default_factory=dict)


class Story:
    """A period, cut in days, weeks or months."""

    def __init__(self, period: Period, first: date, last: date):
        self.period = period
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
    known = _known(asked)
    if not known:
        return _nothing()
    oldest, newest = known
    is_start = not period.start or oldest >= period.start
    first = oldest if is_start else period.start or oldest
    last = min(period.end or newest, date.today())
    if first > last:
        return _nothing()

    story = Story(period, first, last)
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
    change = _change(story, parts, counts.events)
    if change:
        since = story.days(change.since, len(parts) - 1)
        before = story.days(0, change.since - 1)
        groups += [
            Group(days, event)
            for days in (since, before)
            for event in (change.event, None)
        ]
    numbers, more = _count(asked, groups)
    for one, people in zip(spread, numbers, strict=False):
        one["people"] = people
    return {
        "unit": story.unit,
        "people": counts.everybody,
        "once": counts.once,
        "moments": told,
        "change": {
            "event": change.event,
            **since,
            "is_new": change.is_new,
            "people": numbers[-4],
            "of": numbers[-3],
            "before": {"people": numbers[-2], "of": numbers[-1]},
        }
        if change
        else None,
        "sql": [interpolate_sql(query, values), *more],
    }


@dataclass(frozen=True)
class Group:
    """The people of some days, or only those who did something in them."""

    days: Mapping
    event: str | None = None


def _count(asked: Asked, groups: Sequence[Group]) -> tuple[list[int], list[str]]:
    """How many people there are in each group, and the query that says it."""
    if not groups:
        return [], []

    def fits(group: Group) -> str:
        condition = asked.between(group.days["from"], group.days["to"])
        if group.event is None:
            return condition
        return f"{condition} AND event_name = {asked.value(group.event)}"

    names = [f"group_{number}" for number in range(len(groups))]
    is_in = ",\n                ".join(
        f"MAX(CASE WHEN {fits(group)} THEN 1 ELSE 0 END) AS {name}"
        for group, name in zip(groups, names, strict=True)
    )
    query, values = asked.query(f"""
        SELECT {", ".join(f"SUM({name})" for name in names)}
        FROM (
            SELECT
                {is_in}
            FROM events
            WHERE {asked.in_period} AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id
        ) AS each_person
    """)
    [numbers] = asked.db.execute(query, values)
    return [int(number) for number in numbers], [interpolate_sql(query, values)]


def _nothing() -> dict:
    return {"unit": "day", "people": 0, "once": 0, "moments": [], "change": None}


def _known(asked: Asked) -> tuple[date, date] | None:
    """The days of the first event and of the last one, whatever the period."""
    query, values = asked.query(f"""
        SELECT COUNT(*), MIN(timestamp), MAX(timestamp)
        FROM events
        WHERE {asked.fits}
    """)
    [(events, oldest, newest)] = asked.db.execute(query, values)
    return (day_of(oldest), day_of(newest)) if events else None


def _sql(asked: Asked) -> str:
    """One row per person and thing first: a database counts rows faster than people."""
    part, day = (asked.db.as_text(name) for name in ("story_part", "story_day"))
    is_told = f"{asked.in_period} AND {asked.fits} AND user_id IS NOT NULL"
    return f"""
        WITH story_did AS (
            SELECT
                user_id AS story_person,
                {asked.unit_of_event} AS story_part,
                event_name AS story_event,
                COUNT(*) AS story_times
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
            SELECT story_person, SUM(story_times) AS story_times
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
        SELECT 'once', '', '', COUNT(*)
        FROM story_people
        WHERE story_times = 1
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
            case "once":
                counts.once = people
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
            return {**told, "each": round(fmean(people))}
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


def _day(told: dict, days: Mapping[date, int]) -> dict | None:
    """The day that made most of a week or of a month."""
    those = {
        day: people
        for day, people in days.items()
        if told["from"] <= str(day) <= told["to"]
    }
    most, *others = sorted(those.values(), reverse=True) or [0]
    if most < max(ENOUGH, SHARE * told["people"], TIMES * max(others, default=0)):
        return None
    day = next(day for day, people in those.items() if people == most)
    is_record = most == max(days.values()) and len(those) < len(days)
    return {"from": str(day), "to": str(day), "people": most, "is_record": is_record}


def _change(
    story: Story, parts: list[Part], events: Mapping[str, Mapping[date, int]]
) -> Change | None:
    """What people do more than before, or less."""
    if story.unit == "day":  # days have their weekends
        return None
    done = {
        event: [people.get(day, 0) for day in story.starts]
        for event, people in events.items()
    }
    return changed([part.people for part in parts], done)

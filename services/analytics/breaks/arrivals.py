"""New people, and whether they come back: the first step that they can fail."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from statistics import median

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of
from services.analytics.breaks.counts import Counts, times_of
from services.analytics.breaks.falls import BEFORE
from services.analytics.breaks.steps import Step
from services.analytics.breaks.weeks import DAY, WEEK, Weeks

# They have this long to come back, on another day.
WITHIN = WEEK
# Somebody is new when nobody has seen them before. The first weeks of a history see many
# people for the first time, who came long ago.
SEEN_FOR = 8 * WEEK
# A history starts when this share of the people of now came in a week. An event with a
# wrong date can be years older, and a few people can have tried the application first.
STARTED = 1 / 4
# People are remembered when this share of those who usually come back from one week to
# the next also do from one month to the next.
REMEMBERED = 1 / 4
# Weeks at most: where new people come from changes a few times a year.
YEAR = 52


@dataclass(frozen=True)
class Arrival(Step):
    """Somebody comes for the first time, then comes back."""

    start: str = "came"
    end: str = "came back"

    @property
    def said(self) -> dict[str, str]:
        return {"kind": "return"}

    def tries(self, asked: Asked, weeks: Weeks, more: Mapping[str, str]) -> str:
        """``tries`` has a row for each new person, with what their first event says."""
        first, last = str(weeks.first), str(weeks.last)
        until = str(weeks.last + WITHIN)
        given = "".join(
            f", CASE WHEN timestamp = new_at THEN {sql} END AS {name}"
            for name, sql in more.items()
        )
        names = "".join(f", MIN({name}) AS {name}" for name in more)
        return f"""
            new_people AS (
                SELECT user_id AS new_person, MIN(timestamp) AS new_at
                FROM events
                WHERE {asked.fits} AND user_id IS NOT NULL
                GROUP BY user_id
                HAVING {asked.between(first, last, "MIN(timestamp)")}
            ),
            new_events AS (
                SELECT
                    new_person,
                    DATE(new_at) AS new_day,
                    DATE(timestamp) AS new_on{given}
                FROM events JOIN new_people ON user_id = new_person
                WHERE {asked.fits} AND {asked.between(first, until)}
            ),
            tries AS (
                SELECT
                    new_person AS try_person,
                    new_day AS try_day,
                    MAX(
                        CASE WHEN new_on > new_day
                            AND new_on <= {asked.db.add_days("new_day", str(WITHIN.days))}
                        THEN 1 ELSE 0 END
                    ) AS try_done{names}
                FROM new_events
                GROUP BY new_person, new_day
            )
        """


def weeks_of_arrivals(asked: Asked, last: date) -> Weeks:
    """Those whose new people are known, and have had the time to come back."""
    if not are_remembered(asked, last):
        return Weeks(last, 0)
    period = asked.between(str(_all_weeks(last).first), str(last))
    query, values = asked.query(f"""
        SELECT DATE(timestamp), COUNT(DISTINCT user_id)
        FROM events
        WHERE {period} AND {asked.fits} AND user_id IS NOT NULL
        GROUP BY DATE(timestamp)
    """)
    rows = asked.db.execute(query, values)
    return weeks_known({day_of(day): int(people) for day, people in rows}, last)


def _all_weeks(last: date) -> Weeks:
    return Weeks(last, YEAR + (SEEN_FOR + WITHIN) // WEEK)


def weeks_known(people: Mapping[date, int], last: date) -> Weeks:
    """The same, from how many ``people`` came each day.

    When nothing is sent for a day, those who came before cannot come back.
    """
    read = _all_weeks(last)
    each = [0] * read.count
    for day, number in people.items():
        # An engine can read a moment in another time zone, and put it a day away.
        if 0 <= (week := read.of_day(day)) < read.count:
            each[week] += number
    enough = STARTED * median(each[-BEFORE:])
    first = next(week for week, number in enumerate(each) if number >= enough)

    def is_missing(day: date) -> bool:
        """Nobody came, and somebody does on most of these days of the week."""
        usual = [day - at * WEEK in people for at in range(1, BEFORE + 1)]
        return day not in people and sum(usual) > BEFORE / 2

    lately = [last - at * DAY for at in range((BEFORE * WEEK).days)]
    missing = [day for day in lately if is_missing(day)]
    until = min(missing) - DAY if missing else last
    return Weeks.between(read.start(first) + SEEN_FOR, until - WITHIN, most=YEAR)


def month_that_began(last: date) -> date:
    """The first day of the last month whose first week is over."""
    return (last - WEEK + DAY).replace(day=1)


def are_remembered(asked: Asked, last: date) -> bool:
    """Whether people are the same from one month to the next.

    Some tools, such as Umami, give everybody another name on the first of each month:
    those who come back would all be new.
    """
    month = month_that_began(last)
    before, after = asked.value(str(month - WEEK)), asked.value(str(month))
    period = asked.between(str(month - 2 * WEEK), str(month + WEEK - DAY))
    query, values = asked.query(f"""
        WITH each_person AS (
            SELECT
                user_id AS same_person,
                MIN(DATE(timestamp)) AS same_first,
                MAX(DATE(timestamp)) AS same_last,
                MAX(
                    CASE WHEN DATE(timestamp) >= {before} AND DATE(timestamp) < {after}
                    THEN 1 ELSE 0 END
                ) AS same_between
            FROM events
            WHERE {period} AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id
        )
        SELECT
            SUM(CASE WHEN same_first < {before} THEN 1 ELSE 0 END),
            SUM(CASE WHEN same_last >= {after} THEN 1 ELSE 0 END)
        FROM each_person
        WHERE same_between = 1
    """)
    [(usual, now)] = asked.db.execute(query, values)
    return int(now or 0) >= REMEMBERED * int(usual or 0)


def count_arrivals(asked: Asked, weeks: Weeks, properties: Sequence[str]) -> Counts:
    """How many new people came each week, and how many of them came back."""
    arrival = Arrival()
    columns = {f"value_{at}": asked.text_of(name) for at, name in enumerate(properties)}
    by = ", ".join(["count_event", weeks.sql(asked, "try_day"), *columns])
    named = "".join(f", {name}" for name in columns)
    came, came_back = asked.value(arrival.start), asked.value(arrival.end)
    rows = f"""
        {arrival.tries(asked, weeks, columns)},
        count_rows AS (
            SELECT
                count_event,
                {weeks.sql(asked, "try_day")} AS count_week,
                COUNT(*) AS count_times{named}
            FROM tries CROSS JOIN (
                SELECT {came} AS count_event UNION ALL SELECT {came_back}
            ) AS count_events
            WHERE count_event = {came} OR try_done = 1
            GROUP BY {by}
        )
    """
    return times_of(asked, weeks, properties, rows)

"""At what time people do something: all week long, and on each day of it."""

from collections.abc import Callable, Sequence

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of
from services.analytics.analyses.week import Hour, Week
from services.analytics.analyses.words import Event, did, named, percent, verb

HOURS = [f"{hour:02}:00" for hour in range(24)]
ALL_WEEK, WEEKEND = "All week", [5, 6]
DAYS = (
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
)
NO_TIME = -1  # the hour of a date that is only a day. The warehouse says midnight
CLOSED = 16  # hours at most when nobody comes: with more, there is too little to say it
UTC = "The hours are those of the warehouse, most often UTC"


def steps(asked: Asked) -> str:
    """Each person counts once for an hour, on each day that they come.

    The other events stay there: they say from when, and until when, the hours are known.
    """
    db = asked.db
    day = db.first_day("day", "timestamp")
    since_midnight = db.seconds_between(db.as_timestamp(day), "timestamp")
    hour = f"""CASE
                    WHEN {since_midnight} = 0 THEN {NO_TIME}
                    ELSE {db.extract_hour("timestamp")}
                END"""
    return f"""
        each_hour AS (
            SELECT
                user_id,
                {day} AS day,
                {hour} AS at_hour,
                MAX(CASE WHEN {asked.fits} AND {asked.did("event")} THEN 1 ELSE 0 END)
                    AS did_it
            FROM {asked.events}
            WHERE {asked.in_period} AND {asked.until_now}
            GROUP BY user_id, {day}, {hour}
        )
    """


def sql(asked: Asked) -> str:
    weekday = asked.db.extract_day_of_week("day")
    return f"""
        SELECT
            {weekday} AS weekday, at_hour, SUM(did_it) AS times,
            MIN(day) AS first_day, MAX(day) AS last_day
        FROM each_hour
        GROUP BY {weekday}, at_hour
        ORDER BY {weekday}, at_hour
    """


def who_came(day: int | None = None) -> Callable[[Asked, str | None], str]:
    """Those who did it at the hour of a row, on this day of the week or on any."""

    def sql(asked: Asked, row: str | None) -> str:
        # The warehouse starts with Sunday.
        weekday = f"{asked.db.extract_day_of_week('day')} = {((day or 0) + 1) % 7}"
        return f"""
            SELECT DISTINCT user_id
            FROM each_hour
            WHERE did_it = 1 AND at_hour = {HOURS.index(row or "")}
                AND {"1 = 1" if day is None else weekday}
        """

    return sql


def often(average: float) -> str:
    """``41 people a day``, ``1 person every 4 days``."""
    if average < 1 and (days := round(1 / average)) > 1:
        return f"1 person every {days} days"
    number = f"{average:,.{0 if average >= 10 else 1}f}".removesuffix(".0")
    return f"{number} {'person' if number == '1' else 'people'} a day"


def named_days(days: Sequence[int]) -> tuple[str, str]:
    """Their name and its verb: ``the weekend is``, ``Mondays and Tuesdays are``."""
    if days == WEEKEND:
        return "the weekend", "is"
    *names, last = [f"{DAYS[day]}s" for day in days]
    return f"{', '.join(names)} and {last}" if names else last, "are"


def title_of(week: Week, busiest: int, quietest: int, event: str | None) -> str:
    """What stands out: the busiest hour, then a quiet day or the quietest hour."""
    nobody = f"nobody {verb(event, 'does')} {named(event)}" if event else "nobody comes"
    said = [f"{HOURS[busiest]} is the busiest hour"] if week.is_unusual(busiest) else []
    if quiet := week.quiet_days():
        name, verb_of = named_days(quiet)
        is_empty = week.level(quiet) == 0
        said.append(f"{nobody} on {name}" if is_empty else f"{name} {verb_of} quiet")
    elif week.is_unusual(quietest) and week.average(quietest):
        if said:
            return f"{said[0]}, {HOURS[quietest]} the quietest"
        said.append(f"{HOURS[quietest]} is the quietest hour")
    elif week.is_unusual(quietest):
        start, length = week.empty_hours()
        if length <= CLOSED:
            until = HOURS[(start + length) % 24]
            said.append(f"{nobody} from {HOURS[start]} to {until}")
    title = ", and ".join(said) or "no hour stands out"
    return title[0].upper() + title[1:]


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    event = asked.words["event"]
    columns = [Column("Hour", "text")]
    columns += [Column(name, "average") for name in (ALL_WEEK, *DAYS)]
    found = [
        Hour((day - 1) % 7, int(hour), int(times), day_of(first), day_of(last))
        for day, hour, times, first, last in rows
    ]
    hours = [one for one in found if one.hour != NO_TIME]
    done = sum(one.times for one in hours)
    only_days = sum(one.times for one in found) - done
    if not done:
        nobody = f"Nobody {did(event) if event else 'came'}"
        title = "These events have a day, but no time" if only_days else nobody
        return Answer(title, "", columns, rows=[])

    week = Week.of(hours)
    averages = [week.average(hour) for hour in range(24)]
    known = {hour: people for hour, people in enumerate(averages) if people is not None}
    busiest, quietest = (
        max(known, key=known.__getitem__),
        min(known, key=known.__getitem__),
    )
    detail = [f"On average, {often(known[busiest])} at {HOURS[busiest]}"]
    if known[quietest]:
        detail[0] += f" and {often(known[quietest])} at {HOURS[quietest]}"
    quiet = week.quiet_days()
    if level := week.level(quiet):
        others = week.level([day for day in range(7) if day not in quiet])
        name, verb_of = named_days(quiet)
        fewer = f"{percent(others - level, others)} quieter than the other days"
        detail.append(f"{name[0].upper()}{name[1:]} {verb_of} {fewer}")
    if only_days >= (done + only_days) / 100:
        share = percent(only_days, done + only_days)
        detail.append(f"{share} of the dates have no time: they do not count")
    return Answer(
        title=title_of(week, busiest, quietest, event),
        detail=". ".join([*detail, f"{UTC}."]),
        columns=columns,
        rows=[
            [name, averages[hour], *(week.average(hour, [day]) for day in range(7))]
            for hour, name in enumerate(HOURS)
        ],
    )


ANALYSIS = Analysis(
    section="Behavior",
    name="Hours",
    question="At what time do people do {event}",
    words={"event": Event(any="anything")},
    steps=steps,
    sql=sql,
    answer=answer,
    people={
        ALL_WEEK: People("did {event} at {row}", who_came()),
        **{
            name: People(f"did {{event}} on a {name} at {{row}}", who_came(day))
            for day, name in enumerate(DAYS)
        },
    },
    figure="clock",
    icon="M12 6v6l4 2M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20z",
)

"""At what time people do something: all week long, and on each day of it."""

from collections.abc import Callable, Mapping, Sequence

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of
from services.analytics.analyses.week import WEEKS, Hour, Week
from services.analytics.analyses.words import Choice, Event, did, named, percent, verb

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


def often(average: float, day: str | None) -> str:
    """``41 people a day``, ``41 people on a Sunday``, ``1 person every 4 days``."""
    if average < 1 and (days := round(1 / average)) > 1:
        return f"1 person every {days} {day or 'day'}s"
    number = f"{average:,.{0 if average >= 10 else 1}f}".removesuffix(".0")
    who = f"{number} {'person' if number == '1' else 'people'}"
    return f"{who} on a {day}" if day else f"{who} a day"


def named_days(days: Sequence[int]) -> tuple[str, str]:
    """Their name and its verb: ``the weekend is``, ``Mondays and Tuesdays are``."""
    if days == WEEKEND:
        return "the weekend", "is"
    *names, last = [f"{DAYS[day]}s" for day in days]
    return f"{', '.join(names)} and {last}" if names else last, "are"


def when(week: Week, day: int) -> str:
    """``on Sundays``. A few of them do not say what all the others are like."""
    known = max(week.known[day])
    if known >= WEEKS:
        return f"on {DAYS[day]}s"
    return f"on these {known} {DAYS[day]}s" if known > 1 else f"on this {DAYS[day]}"


def what_stands_out(
    week: Week, days: Sequence[int], averages: Mapping[int, float], event: str | None
) -> str:
    """The busiest hour, then a quiet day or the quietest hour."""
    nobody = f"nobody {verb(event, 'does')} {named(event)}" if event else "nobody comes"
    if week.level(days) == 0:
        return nobody
    busiest, quietest = extremes(averages)
    is_busy, is_quiet = (week.is_unusual(hour, days) for hour in (busiest, quietest))
    said = [f"{HOURS[busiest]} is the busiest hour"] if is_busy else []
    if quiet := week.quiet_days() if len(days) > 1 else []:
        name, verb_of = named_days(quiet)
        is_empty = week.level(quiet) == 0
        said.append(f"{nobody} on {name}" if is_empty else f"{name} {verb_of} quiet")
    elif is_quiet and averages[quietest]:
        if said:
            return f"{said[0]}, {HOURS[quietest]} the quietest"
        said.append(f"{HOURS[quietest]} is the quietest hour")
    elif is_quiet:
        start, length = week.empty_hours(days)
        if length <= CLOSED:
            until = HOURS[(start + length) % 24]
            said.append(f"{nobody} from {HOURS[start]} to {until}")
    return ", and ".join(said) or "no hour stands out"


def extremes(averages: Mapping[int, float]) -> tuple[int, int]:
    """The hour that has the most people, and the one that has the fewest."""
    people = averages.__getitem__
    return max(averages, key=people), min(averages, key=people)


def capital(text: str) -> str:
    return text[0].upper() + text[1:]


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    """What stands out all week long, or on the day that is looked at."""
    event, day = asked.words["event"], asked.words["day"]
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
    table = [
        [name, week.average(hour), *(week.average(hour, [one]) for one in range(7))]
        for hour, name in enumerate(HOURS)
    ]
    days = [DAYS.index(day)] if day else range(7)
    known = {
        hour: people
        for hour in range(24)
        if (people := week.average(hour, days)) is not None
    }
    if not known:
        # The period can have some: what comes after the last event is not known.
        title = f"There is no event on a {day} in this period"
        return Answer(title, "", columns, table)
    busiest, quietest = extremes(known)
    detail = []
    if known[busiest]:
        detail.append(f"On average, {often(known[busiest], day)} at {HOURS[busiest]}")
    if known[quietest]:
        detail[0] += f" and {often(known[quietest], day)} at {HOURS[quietest]}"
    quiet = [one for one in week.quiet_days() if one in days]
    if level := week.level(quiet):
        others = week.level([one for one in range(7) if one not in quiet])
        name, verb_of = named_days(quiet)
        fewer = f"{percent(others - level, others)} quieter than the other days"
        detail.append(f"{capital(name)} {verb_of} {fewer}")
    if only_days >= (done + only_days) / 100:
        share = percent(only_days, done + only_days)
        detail.append(f"{share} of the dates have no time: they do not count")
    title = what_stands_out(week, days, known, event)
    return Answer(
        title=capital(f"{when(week, days[0])}, {title}" if day else title),
        detail=". ".join([*detail, f"{UTC}."]),
        columns=columns,
        rows=table,
    )


ANALYSIS = Analysis(
    section="Behavior",
    name="Hours",
    question="At what time do people do {event} on {day}s,",
    words={"event": Event(any="anything"), "day": Choice(DAYS, any="any day")},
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

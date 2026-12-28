"""A place where people came from every week, and from where they no longer come.

The ads are off, a partner removed a link, or people still come and nothing says from
where any more: another place then gains as many of them.
"""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from statistics import fmean, median

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of
from services.analytics.breaks.counts import Group
from services.analytics.breaks.falls import Days, day_of_fall
from services.analytics.breaks.weeks import Weeks
from services.analytics.services.validators import interpolate_sql

SOURCE = "marketing"  # the category of the properties that say where people come from
CHECKED = 3  # places, those that lose the most people first
# Weeks that say what is usual, and how many people come from there in each of them.
USUAL, MANY = 8, 20
# Shares of what is usual: people came from there every week, and do not any more. The
# others still come.
EVERY_WEEK, STOPS, STILL = 1 / 2, 1 / 4, 1 / 2
LASTS = 3  # whole weeks since then: a school or an office can close for two
# Another place has the same people when it gains about as many as are lost, in the weeks
# that follow, and this many times more than it moves from one week to another.
ABOUT, NEXT, MOVES = (0.6, 1.6), 4, 3

# A property and its value: none, when nothing says where people come from.
Place = tuple[str, str | None]
# People who came from each place, week after week.
From = Mapping[Place, Sequence[int]]


@dataclass(frozen=True)
class Stop:
    group: tuple[str, str]
    week: int
    # How many people came from there each week.
    usual: float


@dataclass(frozen=True)
class Gain:
    place: Place
    people: int


def sources_of(asked: Asked) -> list[str]:
    """The properties that say where people come from, as the setup knows them."""
    return [
        one["name"]
        for one in asked.db.get_custom_properties()
        if one["category"] == SOURCE
    ]


def stops_at(people: Sequence[int], others: Sequence[int]) -> int | None:
    """The week when people stop coming from there. It can be cut in two."""
    for week in range(len(people) - LASTS, USUAL - 1, -1):
        before = people[week - USUAL : week]
        usual = median(before)
        low = STOPS * usual
        whole = week if people[week] <= low else week + 1
        since = people[whole:]
        if (
            usual >= MANY
            and min(before) >= EVERY_WEEK * usual
            and len(since) >= LASTS
            and max(since) <= low
            and fmean(others[whole:]) >= STILL * fmean(others[week - USUAL : week])
        ):
            return week
    return None


def who_gains(
    people: From, name: str, *, lost: Sequence[float], week: int, whole: int
) -> Gain | None:
    """Another place of the same property, that has as many more people from then on.

    ``lost`` has the numbers to look for, one after the other.
    """
    gains = []
    for place, those in people.items():
        if place[0] != name:
            continue
        before = those[max(0, week - USUAL) : week]
        usual = median(before)
        moves = fmean(abs(number - usual) for number in before)
        gained = median(those[whole : whole + NEXT]) - usual
        if gained >= MOVES * moves:
            gains.append(Gain(place, round(gained)))
    least, most = ABOUT
    for number in lost:
        close = [
            gain for gain in gains if least * number <= gain.people <= most * number
        ]
        if close:
            return min(
                close, key=lambda gain: (abs(gain.people - number), gain.place[1] or "")
            )
    return None


def who_stops(
    asked: Asked,
    weeks: Weeks,
    names: Sequence[str],
    people: Mapping[Group, Sequence[int]],
) -> Iterator[dict | None]:
    """The places that lose the most people first, those that stop together as one."""
    everybody = people[None]
    places: dict[Place, Sequence[int]] = {}
    stops = []
    for group, those in people.items():
        if group and group[0] in names:
            places[group] = those
            if week := stops_at(those, _others(everybody, those)):
                stops.append(Stop(group, week, median(those[week - USUAL : week])))
    for one in together(stops)[:CHECKED]:
        yield _checked(asked, weeks, places, one)


def together(stops: Sequence[Stop]) -> list[list[Stop]]:
    """Those of the same days: the same people are "google" here, and "cpc" there."""
    found: list[list[Stop]] = []
    ranked = sorted(stops, key=lambda stop: (stop.usual, stop.group), reverse=True)
    for stop in ranked:
        same = [those for those in found if abs(those[0].week - stop.week) <= 1]
        if not same:
            found.append([stop])
        elif same[0][0].group[0] == stop.group[0]:
            same[0].append(stop)
    return found


def _others(everybody: Sequence[int], those: Sequence[int]) -> list[int]:
    return [all_ - some for all_, some in zip(everybody, those, strict=True)]


def _checked(
    asked: Asked, weeks: Weeks, places: From, stops: Sequence[Stop]
) -> dict | None:
    """Since which day, how many people are lost, and from where they come now."""
    place = stops[0].group
    name, value = place
    days, sql = _each_day(asked, weeks, place)
    since = day_of_fall(days, less=STOPS)
    if not since:
        return None
    week = weeks.of_day(since)
    whole = week if weeks.start(week) == since else week + 1
    if weeks.count - whole < LASTS:
        return None

    def moves(those: Sequence[int]) -> tuple[float, float]:
        """How many people come in a week, before that day and since."""
        return median(those[max(0, week - USUAL) : week]), fmean(those[whole:])

    before, now = moves(places[place])
    each = [was - still for was, still in (moves(places[one.group]) for one in stops)]
    places = {**places, (name, None): _from_nowhere(asked, weeks, name)}
    # The same people can be behind all that stopped, or only behind this place.
    gain = who_gains(places, name, lost=[sum(each), each[0]], week=week, whole=whole)
    gained = places[gain.place] if gain else [None] * weeks.count
    return {
        "kind": "source",
        "group": {name: value},
        "from": str(since),
        "to": str(weeks.last),
        "people": round(now, 1),
        "before": round(before),
        "also": [stop.group[1] for stop in stops[1:]],
        "gained": {"value": gain.place[1], "people": gain.people} if gain else None,
        "weeks": [
            {"from": str(start), "people": those, "gained": others}
            for start, those, others in zip(
                weeks.starts, places[place], gained, strict=True
            )
        ],
        "sql": sql,
    }


def _each_day(asked: Asked, weeks: Weeks, place: tuple[str, str]) -> tuple[Days, str]:
    """How many people came each day, and how many of them from there."""
    name, value = place
    is_there = f"{asked.text_of(name)} = {asked.value(value)}"
    query, values = asked.query(f"""
        WITH each_person AS (
            SELECT
                user_id AS from_person,
                DATE(timestamp) AS from_day,
                MAX(CASE WHEN {is_there} THEN 1 ELSE 0 END) AS from_there
            FROM events
            WHERE {_in(asked, weeks)}
            GROUP BY user_id, DATE(timestamp)
        )
        SELECT from_day, COUNT(*), SUM(from_there)
        FROM each_person
        GROUP BY from_day
    """)
    rows = asked.db.execute(query, values)
    days = {day_of(day): (int(people), int(those)) for day, people, those in rows}
    return days, interpolate_sql(query, values)


def _from_nowhere(asked: Asked, weeks: Weeks, name: str) -> list[int]:
    """How many people came each week without anything that says from where."""
    week = weeks.sql(asked, "DATE(timestamp)")
    query, values = asked.query(f"""
        WITH each_person AS (
            SELECT
                user_id AS from_person,
                {week} AS from_week,
                COUNT({asked.text_of(name)}) AS from_known
            FROM events
            WHERE {_in(asked, weeks)}
            GROUP BY user_id, {week}
        )
        SELECT from_week, COUNT(*)
        FROM each_person
        WHERE from_known = 0
        GROUP BY from_week
    """)
    people = [0] * weeks.count
    for start, number in asked.db.execute(query, values):
        if (its_week := weeks.at(start)) is not None:
            people[its_week] = int(number)
    return people


def _in(asked: Asked, weeks: Weeks) -> str:
    period = asked.between(str(weeks.first), str(weeks.last))
    return f"{period} AND {asked.fits} AND user_id IS NOT NULL"

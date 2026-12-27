"""How often people came, and since when they are away, one person after the other."""

from collections.abc import Mapping
from datetime import date, timedelta

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql, parse_date

# Somebody who came on this many days is not like the one before.
STAGES = (1, 2, 7, 30, 100)
MOST = 2000  # people to draw


def loyalty(
    db: AnalyticsDatabase,
    start_date: str | None,
    end_date: str | None,
    filters: Mapping[str, str | None],
) -> dict:
    """The people of each stage, and the days on which some of them came."""
    asked = Asked(db, {}, start_date, end_date, filters)
    window = db.get_resurrection_window_days()
    nothing = {"window": window, "people": 0, "groups": [], "crowd": []}
    known = asked.known_days()
    if not known:
        return nothing
    oldest, newest = known
    start, end = parse_date(start_date), parse_date(end_date)
    first = max(oldest, day_of(start)) if start else oldest
    last = min(day_of(end) if end else newest, date.today())
    if first > last:
        return nothing
    if newest > last and not end:  # nobody has come yet after today
        asked = Asked(db, {}, start_date, str(last), filters)

    queries = [_groups(asked, last, window), _crowd(asked)]
    counted, days = (asked.query(sql) for sql in queries)
    people: dict[int, dict[str, int]] = {
        stage: {"here": 0, "away": 0, "gone": 0} for stage in STAGES
    }
    for stage, seen, count in db.execute(*counted):
        people[int(stage)][seen] = int(count)
    everybody = sum(sum(one.values()) for one in people.values())
    if not everybody:
        return nothing
    crowd: dict[str, list[int]] = {}
    for person, day in db.execute(*days):
        crowd.setdefault(str(person), []).append((day_of(day) - first).days)
    return {
        "first": str(first),
        "last": str(last),
        "window": window,
        "people": everybody,
        "groups": [{"days": stage, **people[stage]} for stage in STAGES],
        "crowd": [[person, sorted(days)] for person, days in sorted(crowd.items())],
        # The last one has the numbers.
        "sql": [interpolate_sql(*days), interpolate_sql(*counted)],
    }


def _days(asked: Asked) -> str:
    return f"""
        WITH loyal_days AS (
            SELECT user_id AS loyal_person, DATE(timestamp) AS loyal_day
            FROM events
            WHERE {asked.in_period} AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id, DATE(timestamp)
        )"""


def _groups(asked: Asked, last: date, window: int) -> str:
    """How many people are at each stage, and still here, away or gone."""
    stages = " ".join(
        f"WHEN loyal_times >= {stage} THEN {stage}" for stage in reversed(STAGES)
    )
    seen = asked.value(str(last - timedelta(window - 1)))
    return f"""{_days(asked)},
        loyal_people AS (
            SELECT
                loyal_person,
                COUNT(*) AS loyal_times,
                MAX(loyal_day) AS loyal_last
            FROM loyal_days
            GROUP BY loyal_person
        ),
        loyal_stages AS (
            SELECT
                CASE {stages} END AS stage,
                CASE
                    WHEN loyal_last >= {asked.value(str(last))} THEN 'here'
                    WHEN loyal_last >= {seen} THEN 'away'
                    ELSE 'gone'
                END AS seen
            FROM loyal_people
        )
        SELECT stage, seen, COUNT(*) AS people
        FROM loyal_stages
        GROUP BY stage, seen
        ORDER BY stage, seen
    """


def _crowd(asked: Asked) -> str:
    """The days of a few people: one of each part, when everybody is in as many parts."""
    return f"""{_days(asked)},
        loyal_parts AS (
            SELECT
                loyal_person,
                NTILE({MOST}) OVER (ORDER BY loyal_person) AS loyal_part
            FROM (SELECT DISTINCT loyal_person FROM loyal_days) AS each_person
        ),
        loyal_crowd AS (
            SELECT MIN(loyal_person) AS drawn_person
            FROM loyal_parts
            GROUP BY loyal_part
        )
        SELECT loyal_person, loyal_day
        FROM loyal_days
        JOIN loyal_crowd ON loyal_person = drawn_person
    """

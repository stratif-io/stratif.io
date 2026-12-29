"""How many visits people made, how long they stayed, and what they did in them."""

from datetime import datetime, timedelta
from typing import NamedTuple

from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql


class Visits(NamedTuple):
    number: int
    seconds: float  # all of them together
    events: int


def count_visits(
    db: AnalyticsDatabase,
    conditions: list[str],
    values: list,
    period: tuple[datetime, datetime] | None = None,
) -> tuple[Visits, str]:
    """The visits that start in the period, and the SQL that counts them.

    A visit lasts as long as the gaps between its events: they are all known after a
    single pass, and nobody has to find its first event and its last one.
    """
    # The one that comes next when the last one is first.
    previous = db.lead("timestamp", 1, "PARTITION BY user_id ORDER BY timestamp DESC")
    timeout = db.get_session_timeout_minutes()
    counted, starts = "steps", []
    if period:
        start, end = period
        # A visit that is already open at the start does not start in the period.
        since = db.moment(start - timedelta(minutes=timeout))
        conditions = ["timestamp >= ?", "timestamp <= ?", *conditions]
        values = [since, db.moment(end), *values]
        starts = [db.moment(start)]
        counted = """(
                SELECT starts, seconds, MAX(
                    CASE WHEN starts = 1 AND timestamp >= ? THEN 1 END
                ) OVER (PARTITION BY user_id ORDER BY timestamp) AS has_started
                FROM steps
            ) AS known
            WHERE has_started = 1"""
    where = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    query = f"""
        WITH moments AS (
            SELECT user_id, timestamp, {previous} AS previous
            FROM events
            {where}
        ),
        steps AS (
            SELECT
                user_id,
                timestamp,
                CASE
                    WHEN previous IS NULL
                        OR {db.minutes_exceeded("previous", "timestamp", timeout)}
                    THEN 1 ELSE 0
                END AS starts,
                {db.seconds_between("previous", "timestamp")} AS seconds
            FROM moments
        )
        SELECT
            SUM(starts) AS visits,
            SUM(CASE WHEN starts = 0 THEN seconds ELSE 0 END) AS seconds,
            COUNT(*) AS events
        FROM {counted}
    """
    values = [*values, *starts]
    [(number, seconds, events)] = db.execute(query, values)
    visits = Visits(int(number or 0), float(seconds or 0), events)
    return visits, interpolate_sql(query, values)

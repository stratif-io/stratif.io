"""What people start, and whether they end it."""

from collections.abc import Mapping

from services.analytics.analyses.asked import Asked

DAY = 24 * 60 * 60  # seconds
# Seconds. Sooner than that, the same start again is a second click, or sent twice.
TWICE = 10


def tries(
    asked: Asked, start: str, end: str, more: Mapping[str, str], where: str
) -> str:
    """The first steps of a query. ``tries`` has a row for each time somebody starts.

    It is done when the end is what comes next, within a day: starting again is another
    try. ``more`` gives it other columns, in SQL. An event that comes after the period
    can still end what started in it: ``where`` says which events are read.
    """
    starts, ends = asked.value(start), asked.value(end)
    # At the same second, what ends a try comes after what starts it.
    window = f"""
        PARTITION BY user_id
        ORDER BY timestamp, CASE WHEN event_name = {ends} THEN 1 ELSE 0 END
    """
    given = "".join(f", {sql} AS {name}" for name, sql in more.items())
    names = "".join(f", {name}" for name in more)
    seconds = asked.db.seconds_between("try_at", "try_next_at")
    # When nothing comes next, some engines give an empty text and not NULL.
    is_again = f"try_next = {starts} AND {seconds} <= {TWICE}"
    return f"""
        tried AS (
            SELECT
                user_id AS try_person,
                timestamp AS try_at,
                event_name AS try_event,
                {asked.db.lead("event_name", 1, window)} AS try_next,
                {asked.db.lead("timestamp", 1, window)} AS try_next_at{given}
            FROM {asked.events}
            WHERE event_name IN ({starts}, {ends})
                AND {where} AND user_id IS NOT NULL
        ),
        tries AS (
            SELECT
                try_person,
                DATE(try_at) AS try_day,
                CASE WHEN try_next = {ends} AND {seconds} <= {DAY}
                    THEN 1 ELSE 0 END AS try_done{names}
            FROM tried
            WHERE try_event = {starts}
                AND CASE WHEN {is_again} THEN 0 ELSE 1 END = 1
        )
    """

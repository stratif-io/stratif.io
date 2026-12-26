"""SQL of the paths that people take: events that come one after the other."""

from collections.abc import Callable

from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.sql_builder import epoch_diff_seconds, string_concat
from services.analytics.services.views import session_events_ctes

SECONDS = {"seconds": 1, "minutes": 60, "hours": 3600, "days": 86400}


def generate_path_analysis_query(
    db: AnalyticsDatabase,
    conditions: list[str],
    params: list,
    *,
    start_event: str | None,
    end_event: str | None,
    min_path_length: int,
    max_path_length: int,
    max_time_between_events: int | None,
    time_unit: str,
    top_n: int,
    group_by: str,
) -> tuple[str, list]:
    """SQL of the most common paths, and its parameters.

    A path starts at each event, and takes the 1, 2, 3... that come after it: among all
    the events of the person, or those of the session if *group_by* is ``session_id``.
    The events are read once and nothing gathers them: millions fit in little memory.

    Args:
        conditions: What the events must be, with a ``?`` for each of *params*.
        min_path_length: Events in a path, both ends included. The most it can have is
            *max_path_length*.
        max_time_between_events: Between an event and the next one, in *time_unit*.
    """
    dialect = db.get_dialect()
    where = "WHERE " + " AND ".join(conditions) if conditions else ""
    if group_by == "session_id":
        timeout = db.get_session_timeout_minutes()
        sessions = session_events_ctes(timeout, dialect, where).strip() + ",\n"
        source, owner = "session_events", "user_id, session_number"
    else:
        sessions, source, owner = "", f"events {where}", "user_id"
    in_order, clause = db.window(
        "in_order", f"PARTITION BY {owner} ORDER BY timestamp, event_name"
    )
    # Some engines give an empty name, and no NULL, to an event that does not exist.
    next_ones = "".join(
        f""",
        {db.lead("event_name", n - 1, in_order)} AS event_{n},
        {db.lead("timestamp", n - 1, in_order)} AS time_{n},
        {db.lead("1", n - 1, in_order)} AS exists_{n}"""
        for n in range(2, max_path_length + 1)
    )

    def names(length: int) -> str:
        others = (
            part for n in range(2, length + 1) for part in ("' -> '", f"event_{n}")
        )
        return string_concat("event_1", *others, dialect=dialect)

    def seconds(start: int, end: int) -> str:
        return epoch_diff_seconds(f"time_{start}", f"time_{end}", dialect)

    lengths = range(min_path_length, max_path_length + 1)

    def by_length(value: Callable[[int], str]) -> str:
        # Not `CASE path_length WHEN`: ClickHouse only takes constants there.
        cases = (
            f"\n            WHEN path_length = {n} THEN {value(n)}" for n in lengths
        )
        return f"CASE{''.join(cases)}\n        END"

    kept = [f"{by_length(lambda n: f'exists_{n}')} = 1"]
    if max_time_between_events:
        longest = max_time_between_events * SECONDS[time_unit]
        kept += [
            f"(path_length < {n} OR {seconds(n - 1, n)} <= {longest})"
            for n in range(2, max_path_length + 1)
        ]
    ends = {"first_event = ?": start_event, "last_event = ?": end_event}
    ends = {condition: event for condition, event in ends.items() if event}
    query = f"""
WITH {sessions}next_events AS (
    SELECT
        user_id,
        event_name AS event_1,
        timestamp AS time_1{next_ones}
    FROM {source} {clause}
),
paths AS (
    SELECT
        user_id,
        path_length,
        {by_length(names)} AS path,
        event_1 AS first_event,
        {by_length(lambda n: f"event_{n}")} AS last_event,
        {by_length(lambda n: seconds(1, n))} AS duration_sec
    FROM next_events
    CROSS JOIN ({" UNION ALL ".join(f"SELECT {n} AS path_length" for n in lengths)}) lengths
    WHERE {" AND ".join(kept)}
)
SELECT
    path,
    path_length,
    COUNT(*) AS occurrence_count,
    COUNT(DISTINCT user_id) AS unique_users,
    ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) AS percentage_of_total,
    AVG(duration_sec) AS avg_time_to_complete
FROM paths
{"WHERE " + " AND ".join(ends) if ends else ""}
GROUP BY path, path_length
ORDER BY occurrence_count DESC, path_length, path
LIMIT {top_n}
""".strip()
    return query, [*params, *ends.values()]

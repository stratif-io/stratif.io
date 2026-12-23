"""Inline CTE definitions for analytics derived datasets.

These functions return CTE chains (everything that follows the WITH keyword,
without the WITH keyword itself) so that callers can compose them into any
query without needing write access to the target database.

All functions accept a *dialect* parameter and use helpers from
``stratifio.services.sql_builder`` to emit the correct SQL for each engine.
The generated CTEs are valid for DuckDB, SQLite, PostgreSQL, MySQL,
BigQuery, Snowflake, and Redshift without any post-processing.
"""

from services.analytics.services.sql_builder import (
    cast_to_text,
    epoch_diff_seconds,
    interval_minutes_exceeded,
    lag_expr,
    string_concat,
)


def session_events_ctes(
    session_timeout_minutes: int, dialect: str, events_prefilter: str
) -> str:
    """CTE chain (without WITH) that defines ``session_events``.

    Segments events into sessions based on an inactivity gap.  A new session
    starts whenever the gap between two consecutive events of the same user
    exceeds *session_timeout_minutes*.

    Columns exposed by ``session_events``:
        user_id        TEXT
        event_name     TEXT
        timestamp      TIMESTAMP
        session_number INTEGER — 1 for the first session of the user

    Args:
        session_timeout_minutes: Inactivity gap that starts a new session.
        dialect: Target SQL dialect (duckdb | sqlite | postgres | mysql | …)
        events_prefilter: Full ``WHERE ...`` clause applied to the ``events``
            scan in the first CTE stage. Empty → full-table scan.
    """
    interval_check = interval_minutes_exceeded(
        "prev_timestamp", "timestamp", session_timeout_minutes, dialect
    )
    lag_ts = lag_expr("timestamp", 1, dialect)
    lag_frame = (
        " ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING"
        if dialect == "clickhouse"
        else ""
    )

    # RANGE, not ROWS: what happens at the same moment is in the same session.
    return f"""
events_with_lag AS (
    SELECT
        user_id,
        event_name,
        timestamp,
        {lag_ts} OVER (PARTITION BY user_id ORDER BY timestamp{lag_frame}) AS prev_timestamp
    FROM events
    {events_prefilter}
),
session_markers AS (
    SELECT
        user_id,
        event_name,
        timestamp,
        CASE
            WHEN prev_timestamp IS NULL
                OR {interval_check}
            THEN 1
            ELSE 0
        END AS is_new_session
    FROM events_with_lag
),
session_events AS (
    SELECT
        user_id,
        event_name,
        timestamp,
        SUM(is_new_session) OVER (
            PARTITION BY user_id
            ORDER BY timestamp
            RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS session_number
    FROM session_markers
)"""


def session_ctes(
    session_timeout_minutes: int = 30,
    dialect: str = "duckdb",
    events_prefilter: str = "",
) -> str:
    """CTE chain (without WITH) that defines ``derived_sessions``.

    Usage:
        db.execute(f"WITH {session_ctes(30, db.get_dialect())} SELECT ... FROM derived_sessions")

    For endpoints that only care about sessions starting within a known time
    window, pass ``events_prefilter`` to push a WHERE clause into the first
    CTE stage. Any session starting in ``[T_start, T_end]`` is fully
    determined by events in ``[T_start - timeout_minutes, T_end]`` — older
    events can't participate (their gap > timeout → new session by
    definition). This turns the window-function passes from full-table scans
    into time-scoped scans. On large tables that's ~10-100x faster.

        events_prefilter = "WHERE timestamp >= ? AND timestamp <= ?"
        # caller binds ? to [period_start - timeout, period_end]

    Columns exposed by ``derived_sessions``:
        session_id  TEXT   — unique per user+session
        user_id     TEXT
        start_time  TIMESTAMP — first event of the session
        duration_sec FLOAT  — seconds from first to last event
        event_count INTEGER

    Args:
        session_timeout_minutes: Inactivity gap that starts a new session.
        dialect: Target SQL dialect (duckdb | sqlite | postgres | mysql | …)
        events_prefilter: Optional full ``WHERE ...`` clause applied to the
            ``events`` scan in the first CTE stage. Empty → full-table scan
            (backward-compat default).
    """
    events_ctes = session_events_ctes(
        session_timeout_minutes, dialect, events_prefilter
    )
    duration_expr = epoch_diff_seconds("MIN(timestamp)", "MAX(timestamp)", dialect)
    session_num_cast = cast_to_text("session_number", dialect)
    session_id_expr = string_concat("user_id", "'-'", session_num_cast, dialect=dialect)

    return f"""{events_ctes},
derived_sessions AS (
    SELECT
        {session_id_expr} AS session_id,
        user_id,
        MIN(timestamp) AS start_time,
        {duration_expr} AS duration_sec,
        COUNT(*) AS event_count
    FROM session_events
    GROUP BY user_id, session_number
)"""

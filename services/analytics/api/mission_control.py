"""Mission Control API endpoints."""

import json
from collections import defaultdict
from collections.abc import Iterator
from datetime import date, datetime, timedelta
from inspect import cleandoc
from statistics import mean
from typing import Annotated, NamedTuple

from fastapi import APIRouter, Depends, HTTPException, Query

from services.analytics.services import get_analytics_db, query_cache
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.sql_builder import date_diff_days, date_trunc
from services.analytics.services.validators import (
    interpolate_sql,
    parse_date,
    to_sql_datetime,
)
from services.analytics.services.views import session_ctes

router = APIRouter(prefix="/api", tags=["mission-control"])


class Period(NamedTuple):
    """Two moments, both included."""

    start: datetime
    end: datetime

    def before(self) -> "Period":
        """The period before, as many whole days earlier.

        A period that stops today at 10:35 is compared with one that also stops at
        10:35.
        """
        days = timedelta(days=(self.end.date() - self.start.date()).days + 1)
        return Period(self.start - days, self.end - days)

    def days(self) -> Iterator[date]:
        """Each day, even those that the period cuts."""
        day = self.start.date()
        while day <= self.end.date():
            yield day
            day += timedelta(days=1)


def _parse_request_params(
    start_date: str,
    end_date: str,
    filters: str | None,
    db: AnalyticsDatabase,
) -> tuple[Period, list[str], list]:
    """Parse and validate common query params; raise HTTP 400 on invalid input."""
    parse_date(start_date)
    parse_date(end_date)
    period = Period(
        datetime.fromisoformat(to_sql_datetime(start_date, "00:00:00")),
        datetime.fromisoformat(to_sql_datetime(end_date, "23:59:59")),
    )
    if period.start > period.end:
        raise HTTPException(status_code=400, detail="start_date must be <= end_date.")

    filter_clauses: list[str] = []
    filter_params: list = []
    if filters:
        try:
            filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=400, detail="Invalid filters JSON."
            ) from None

    return period, filter_clauses, filter_params


def _fetch_single_metric(
    db: AnalyticsDatabase,
    metric: str,
    period: Period,
    filter_clauses: list[str],
    filter_params: list,
) -> tuple[float, str | list[str]]:
    """Run only the SQL needed for the requested metric; return (value, sql_string)."""
    ps, pe = db.moment(period.start), db.moment(period.end)
    first_day, last_day = period.start.date(), period.end.date()
    ev_where: list[str] = ["timestamp >= ?", "timestamp <= ?"]
    ev_params: list = [ps, pe]
    ev_where.extend(filter_clauses)
    ev_params.extend(filter_params)
    ev_where_sql = "WHERE " + " AND ".join(ev_where)

    if metric == "total_events":
        sql = f"SELECT COUNT(*) FROM events {ev_where_sql}"
        rows = db.execute(sql, ev_params)
        return rows[0][0] if rows else 0, interpolate_sql(sql, ev_params)

    if metric == "unique_users":
        sql = f"SELECT COUNT(DISTINCT user_id) FROM events {ev_where_sql}"
        rows = db.execute(sql, ev_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, ev_params)

    if metric in (
        "total_sessions",
        "avg_session_duration_sec",
        "avg_events_per_session",
    ):
        timeout = db.get_session_timeout_minutes()
        dialect = db.get_dialect()

        # A session that is already open at the start does not start in the period.
        since = db.moment(period.start - timedelta(minutes=timeout))
        events_prefilter_where: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        events_prefilter_params: list = [since, pe]
        events_prefilter_where.extend(filter_clauses)
        events_prefilter_params.extend(filter_params)
        events_prefilter_sql = "WHERE " + " AND ".join(events_prefilter_where)

        sess_where: list[str] = ["ds.start_time >= ?", "ds.start_time <= ?"]
        sess_params: list = list(events_prefilter_params) + [ps, pe]
        if filter_clauses:
            sess_where.append(
                f"ds.user_id IN (SELECT DISTINCT user_id FROM events {ev_where_sql})"
            )
            sess_params.extend(ev_params)
        sess_where_sql = "WHERE " + " AND ".join(sess_where)

        if metric == "total_sessions":
            agg = "COUNT(*)"
        elif metric == "avg_session_duration_sec":
            agg = "AVG(ds.duration_sec)"
        else:
            agg = "AVG(ds.event_count)"

        sql = f"""
            WITH {session_ctes(timeout, dialect, events_prefilter=events_prefilter_sql)}
            SELECT {agg} FROM derived_sessions ds {sess_where_sql}
            """
        rows = db.execute(sql, sess_params)
        return (round(rows[0][0] or 0.0, 2) if rows else 0.0), interpolate_sql(
            sql, sess_params
        )

    if metric == "new_users":
        # First event *within the filtered segment* falls in period: so new,
        # returning and resurrected people add up to all the people.
        new_where_sql = (
            ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""
        )
        sql = f"""
            SELECT COUNT(*)
            FROM (
                SELECT user_id
                FROM events
                {new_where_sql}
                GROUP BY user_id
                HAVING MIN(timestamp) >= ? AND MIN(timestamp) <= ?
            ) t
            """
        params = list(filter_params) + [ps, pe]
        rows = db.execute(sql, params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, params)

    if metric in ("returning_users", "resurrected_users"):
        # Prior history must be scoped to the same filtered segment as the
        # current period — a user whose global history differs from their
        # history within the filter (e.g. events with different country/plan)
        # would otherwise be miscategorized.
        resurrection_cutoff = first_day - timedelta(
            days=db.get_resurrection_window_days()
        )
        prior_where = ["timestamp < ?"] + list(filter_clauses)
        prior_where_sql = "WHERE " + " AND ".join(prior_where)
        having = (
            "HAVING MAX(DATE(timestamp)) >= ?"
            if metric == "returning_users"
            else "HAVING MAX(DATE(timestamp)) < ?"
        )
        # A single last_seen subquery replaces the previous redundant
        # (prior_active ∧ last_seen) pair — the HAVING clause already implies
        # the user had prior activity.
        last_seen_subq = (
            f"SELECT user_id FROM events {prior_where_sql} GROUP BY user_id {having}"
        )
        sql = f"""
            SELECT COUNT(DISTINCT e.user_id)
            FROM events e
            {ev_where_sql}
            AND e.user_id IN ({last_seen_subq})
            """
        params = (
            list(ev_params) + [ps] + list(filter_params) + [str(resurrection_cutoff)]
        )
        rows = db.execute(sql, params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, params)

    if metric == "churned_users":
        # Both sides (prev period, current period) must apply the same
        # filters, otherwise "churned US users" becomes "anyone active last
        # period (globally) who's absent from the US segment this period".
        previous = period.before()
        prev_where = ["timestamp >= ?", "timestamp <= ?"] + list(filter_clauses)
        prev_where_sql = "WHERE " + " AND ".join(prev_where)
        sql = f"""
            SELECT COUNT(DISTINCT user_id)
            FROM events
            {prev_where_sql}
              AND user_id NOT IN (
                SELECT DISTINCT user_id FROM events {ev_where_sql}
              )
            """
        params = (
            [db.moment(previous.start), db.moment(previous.end)]
            + list(filter_params)
            + list(ev_params)
        )
        rows = db.execute(sql, params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, params)

    if metric == "retention_rate":
        previous = period.before()
        prev_uniq_where: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        prev_uniq_params_r: list = [db.moment(previous.start), db.moment(previous.end)]
        prev_uniq_where.extend(filter_clauses)
        prev_uniq_params_r.extend(filter_params)
        prev_uniq_where_sql = "WHERE " + " AND ".join(prev_uniq_where)
        prev_uniq_sql = (
            f"SELECT COUNT(DISTINCT user_id) FROM events {prev_uniq_where_sql}"
        )
        prev_uniq_rows = db.execute(prev_uniq_sql, prev_uniq_params_r)
        prev_unique = prev_uniq_rows[0][0] if prev_uniq_rows else 0
        retained_sql = f"""
            SELECT COUNT(DISTINCT user_id)
            FROM events {ev_where_sql}
            AND user_id IN (
                SELECT DISTINCT user_id FROM events {prev_uniq_where_sql}
            )
            """
        retained_params = ev_params + prev_uniq_params_r
        retained_rows = db.execute(retained_sql, retained_params)
        retained = retained_rows[0][0] if retained_rows else 0
        value = round(retained / prev_unique, 4) if prev_unique else 0.0
        return value, [
            interpolate_sql(prev_uniq_sql, prev_uniq_params_r),
            interpolate_sql(retained_sql, retained_params),
        ]

    if metric == "wau":
        wau_start = last_day - timedelta(days=6)
        wau_start_ts = db.moment(f"{wau_start} 00:00:00")
        wau_where: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        wau_params: list = [wau_start_ts, pe]
        wau_where.extend(filter_clauses)
        wau_params.extend(filter_params)
        wau_where_sql = "WHERE " + " AND ".join(wau_where)
        sql = f"SELECT COUNT(DISTINCT user_id) FROM events {wau_where_sql}"
        rows = db.execute(sql, wau_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, wau_params)

    if metric == "avg_active_days":
        sql = f"""
            SELECT AVG(active_days) FROM (
                SELECT user_id, COUNT(DISTINCT DATE(timestamp)) AS active_days
                FROM events {ev_where_sql}
                GROUP BY user_id
            ) t
            """
        rows = db.execute(sql, ev_params)
        return (round(rows[0][0] or 0.0, 2) if rows else 0.0), interpolate_sql(
            sql, ev_params
        )

    if metric == "power_users":
        threshold = db.get_power_user_threshold_days()
        sql = f"""
            SELECT COUNT(*) FROM (
                SELECT user_id
                FROM events {ev_where_sql}
                GROUP BY user_id
                HAVING COUNT(DISTINCT DATE(timestamp)) >= ?
            ) t
            """
        params = ev_params + [threshold]
        rows = db.execute(sql, params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, params)

    # dau_mau_ratio
    if metric != "dau_mau_ratio":
        raise ValueError(f"Unknown metric: {metric}")

    # Single-query implementation: deduplicate to (user_id, day) pairs once,
    # then derive both MAU (distinct users in window) and avg DAU
    # (COUNT(*) / COUNT(DISTINCT d) == SUM of daily active users / num days)
    # from the same scan.
    mau_start = last_day - timedelta(days=29)  # 30-day window
    mau_where: list[str] = ["timestamp >= ?", "timestamp <= ?"]
    mau_params: list = [db.moment(f"{mau_start} 00:00:00"), pe]
    mau_where.extend(filter_clauses)
    mau_params.extend(filter_params)
    mau_where_sql = "WHERE " + " AND ".join(mau_where)
    sql = f"""
        WITH user_days AS (
            SELECT DISTINCT user_id, DATE(timestamp) AS d
            FROM events {mau_where_sql}
        )
        SELECT
            COUNT(DISTINCT user_id) AS mau,
            1.0 * COUNT(*) / NULLIF(COUNT(DISTINCT d), 0) AS avg_dau
        FROM user_days
        """
    rows = db.execute(sql, mau_params)
    mau = rows[0][0] if rows else 0
    avg_dau = rows[0][1] if rows else 0.0
    value = round((avg_dau or 0.0) / mau, 4) if mau else 0.0
    return value, interpolate_sql(sql, mau_params)


def _fetch_single_metric_all_time(
    db: AnalyticsDatabase,
    metric: str,
    filter_clauses: list[str],
    filter_params: list,
) -> tuple[float, str | list[str]]:
    """Run the metric query over all time (no date bounds); return (value, sql_string)."""
    ev_where_sql = ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""

    if metric == "total_events":
        sql = f"SELECT COUNT(*) FROM events {ev_where_sql}"
        rows = db.execute(sql, filter_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, filter_params)

    if metric == "unique_users":
        sql = f"SELECT COUNT(DISTINCT user_id) FROM events {ev_where_sql}"
        rows = db.execute(sql, filter_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, filter_params)

    if metric in (
        "total_sessions",
        "avg_session_duration_sec",
        "avg_events_per_session",
    ):
        timeout = db.get_session_timeout_minutes()
        dialect = db.get_dialect()
        if metric == "total_sessions":
            agg = "COUNT(*)"
        elif metric == "avg_session_duration_sec":
            agg = "AVG(ds.duration_sec)"
        else:
            agg = "AVG(ds.event_count)"
        if ev_where_sql:
            sess_where_sql = f"WHERE ds.user_id IN (SELECT DISTINCT user_id FROM events {ev_where_sql})"
        else:
            sess_where_sql = ""
        sql = f"WITH {session_ctes(timeout, dialect)} SELECT {agg} FROM derived_sessions ds {sess_where_sql}"
        rows = db.execute(sql, filter_params)
        return (round(rows[0][0] or 0.0, 2) if rows else 0.0), interpolate_sql(
            sql, filter_params
        )

    if metric == "new_users":
        # All users are "new" in all-time context — return unique users
        sql = f"SELECT COUNT(DISTINCT user_id) FROM events {ev_where_sql}"
        rows = db.execute(sql, filter_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, filter_params)

    if metric in ("returning_users", "resurrected_users"):
        return 0, ""

    if metric in ("churned_users", "retention_rate"):
        return 0.0, ""  # not meaningful without a fixed period

    if metric == "wau":
        # All-time: use last 7 days of all available data
        wau_where_sql = (
            ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""
        )
        bounds = db.execute(
            f"SELECT MAX(DATE(timestamp)) FROM events {wau_where_sql}",
            filter_params,
        )
        if not bounds or bounds[0][0] is None:
            return 0, ""
        max_day = bounds[0][0]
        max_day_dt = datetime.strptime(str(max_day), "%Y-%m-%d").date()
        wau_start_at = max_day_dt - timedelta(days=6)
        wau_at_where: list[str] = ["DATE(timestamp) >= ?", "DATE(timestamp) <= ?"]
        wau_at_params: list = [str(wau_start_at), str(max_day)]
        if filter_clauses:
            wau_at_where.extend(filter_clauses)
            wau_at_params.extend(filter_params)
        wau_at_where_sql = "WHERE " + " AND ".join(wau_at_where)
        sql = f"SELECT COUNT(DISTINCT user_id) FROM events {wau_at_where_sql}"
        rows = db.execute(sql, wau_at_params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, wau_at_params)

    if metric == "avg_active_days":
        ev_where_sql_at = (
            ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""
        )
        sql = f"""
            SELECT AVG(active_days) FROM (
                SELECT user_id, COUNT(DISTINCT DATE(timestamp)) AS active_days
                FROM events {ev_where_sql_at}
                GROUP BY user_id
            ) t
            """
        rows = db.execute(sql, filter_params)
        return (round(rows[0][0] or 0.0, 2) if rows else 0.0), interpolate_sql(
            sql, filter_params
        )

    if metric == "power_users":
        threshold = db.get_power_user_threshold_days()
        ev_where_sql_at = (
            ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""
        )
        sql = f"""
            SELECT COUNT(*) FROM (
                SELECT user_id FROM events {ev_where_sql_at}
                GROUP BY user_id
                HAVING COUNT(DISTINCT DATE(timestamp)) >= ?
            ) t
            """
        params = filter_params + [threshold]
        rows = db.execute(sql, params)
        return (rows[0][0] if rows else 0), interpolate_sql(sql, params)

    # dau_mau_ratio — not meaningful without a fixed period, return 0
    return 0.0, ""


SUPPORTED_METRICS = {
    "total_events",
    "unique_users",
    "total_sessions",
    "avg_session_duration_sec",
    "avg_events_per_session",
    "new_users",
    "returning_users",
    "resurrected_users",
    "dau_mau_ratio",
    "churned_users",
    "retention_rate",
    "wau",
    "avg_active_days",
    "power_users",
}
SUPPORTED_GRANULARITIES = ("hour", "day", "week", "month", "quarter", "year")
# The other figures are about the days of people: they have no hours.
BY_HOUR = {
    "total_events",
    "unique_users",
    "total_sessions",
    "avg_session_duration_sec",
    "avg_events_per_session",
}
# From the first day of a unit, this many days later is always in the next one.
A_UNIT_LATER = {"day": 1, "week": 7, "month": 31, "quarter": 92, "year": 366}


@router.get("/mission-control/metric")
def get_mission_control_metric(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    metric: str = Query(..., description="Metric name"),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of dimension filters"),
) -> dict:
    """Return current and previous period scalar for a single metric."""
    if metric not in SUPPORTED_METRICS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported metric '{metric}'. Supported: {sorted(SUPPORTED_METRICS)}",
        )

    cached = query_cache.get(
        db.connection_id, "mc_metric", metric, start_date, end_date, filters
    )
    if cached is not None:
        return cached

    filter_clauses: list[str] = []
    filter_params: list = []
    if filters:
        try:
            filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=400, detail="Invalid filters JSON."
            ) from None

    if start_date and end_date:
        period, filter_clauses, filter_params = _parse_request_params(
            start_date, end_date, filters, db
        )
        current_value, current_sql = _fetch_single_metric(
            db, metric, period, filter_clauses, filter_params
        )
        previous_value, previous_sql = _fetch_single_metric(
            db, metric, period.before(), filter_clauses, filter_params
        )
    else:
        current_value, current_sql = _fetch_single_metric_all_time(
            db, metric, filter_clauses, filter_params
        )
        previous_value = None
        previous_sql = None

    breakdown: dict | None = None

    if metric == "retention_rate" and start_date and end_date:
        previous = period.before()

        # Build current-period where clause for the retained subquery
        ev_where_b: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        ev_params: list = [db.moment(period.start), db.moment(period.end)]
        ev_where_b.extend(filter_clauses)
        ev_params.extend(filter_params)
        ev_where_sql = "WHERE " + " AND ".join(ev_where_b)

        # Previous period unique users (with filters applied)
        prev_uniq_where_b: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        prev_uniq_params_b: list = [db.moment(previous.start), db.moment(previous.end)]
        prev_uniq_where_b.extend(filter_clauses)
        prev_uniq_params_b.extend(filter_params)
        prev_uniq_where_sql_b = "WHERE " + " AND ".join(prev_uniq_where_b)
        prev_uniq_rows_b = db.execute(
            f"SELECT COUNT(DISTINCT user_id) FROM events {prev_uniq_where_sql_b}",
            prev_uniq_params_b,
        )
        prev_uniq_b = prev_uniq_rows_b[0][0] if prev_uniq_rows_b else 0

        # Users retained (active in current period AND previous period)
        retained_rows_b = db.execute(
            f"""
            SELECT COUNT(DISTINCT user_id)
            FROM events {ev_where_sql}
            AND user_id IN (
                SELECT DISTINCT user_id FROM events {prev_uniq_where_sql_b}
            )
            """,
            ev_params + prev_uniq_params_b,
        )
        retained_b = retained_rows_b[0][0] if retained_rows_b else 0
        breakdown = {
            "retained_count": int(retained_b),
            "prev_unique_users": int(prev_uniq_b),
        }

    if metric == "dau_mau_ratio" and start_date and end_date:
        mau_start_bk = period.end.date() - timedelta(days=29)  # 30-day window
        mau_where_bk: list[str] = ["timestamp >= ?", "timestamp <= ?"]
        mau_params_bk: list = [
            db.moment(f"{mau_start_bk} 00:00:00"),
            db.moment(period.end),
        ]
        mau_where_bk.extend(filter_clauses)
        mau_params_bk.extend(filter_params)
        mau_where_sql_bk = "WHERE " + " AND ".join(mau_where_bk)
        bk_rows = db.execute(
            f"""
            WITH user_days AS (
                SELECT DISTINCT user_id, DATE(timestamp) AS d
                FROM events {mau_where_sql_bk}
            )
            SELECT
                COUNT(DISTINCT user_id) AS mau,
                1.0 * COUNT(*) / NULLIF(COUNT(DISTINCT d), 0) AS avg_dau
            FROM user_days
            """,
            mau_params_bk,
        )
        mau_bk = bk_rows[0][0] if bk_rows else 0
        dau_bk = round(bk_rows[0][1] or 0.0, 2) if bk_rows else 0.0
        breakdown = {
            "avg_dau": dau_bk,
            "mau_30d": int(mau_bk),
        }

    all_sqls: list[str] = []
    for s in [current_sql] if isinstance(current_sql, str) else (current_sql or []):
        if s:
            all_sqls.append(s)
    for s in [previous_sql] if isinstance(previous_sql, str) else (previous_sql or []):
        if s:
            all_sqls.append(s)

    result = {
        "metric": metric,
        "current": float(current_value),
        "previous": float(previous_value) if previous_value is not None else None,
        "sql": all_sqls if len(all_sqls) > 1 else (all_sqls[0] if all_sqls else ""),
        **({"breakdown": breakdown} if breakdown is not None else {}),
    }
    query_cache.set(
        db.connection_id, result, "mc_metric", metric, start_date, end_date, filters
    )
    return result


def _trunc_to_bucket(d: date, granularity: str) -> date:
    """Truncate a date to the start of the granularity bucket."""
    if granularity in ("hour", "day"):
        return d
    if granularity == "week":
        return d - timedelta(days=d.weekday())  # ISO Monday
    if granularity == "month":
        return d.replace(day=1)
    if granularity == "quarter":
        return d.replace(month=((d.month - 1) // 3) * 3 + 1, day=1)
    if granularity == "year":
        return d.replace(month=1, day=1)
    return d


def _trend_query(
    db: AnalyticsDatabase,
    metric: str,
    granularity: str,
    period: Period,
    filter_clauses: list[str],
    filter_params: list,
) -> tuple[str, list]:
    """SQL of a line, and its parameters: the start of a unit, and its figure.

    A unit without anybody can be absent. Outside of ``BY_HOUR``, the shortest unit is a
    day, and ``dau_mau_ratio`` always goes day by day.
    """
    dialect = db.get_dialect()
    start, end = db.moment(period.start), db.moment(period.end)
    first_day, last_day = period.start.date(), period.end.date()

    def where(*conditions: str) -> str:
        every = [*conditions, *filter_clauses]
        return "WHERE " + " AND ".join(every) if every else ""

    between = where("timestamp >= ?", "timestamp <= ?")
    in_period = [start, end, *filter_params]

    if metric in ("total_events", "unique_users"):
        unit = date_trunc(granularity, "timestamp", dialect)
        figure = "COUNT(*)" if metric == "total_events" else "COUNT(DISTINCT user_id)"
        query = f"""
            SELECT {unit}, {figure} AS {metric}
            FROM events
            {between}
            GROUP BY {unit}
            ORDER BY 1
            """
        return query, in_period

    if metric in (
        "total_sessions",
        "avg_session_duration_sec",
        "avg_events_per_session",
    ):
        figure = {
            "total_sessions": "COUNT(*)",
            "avg_session_duration_sec": "AVG(ds.duration_sec)",
            "avg_events_per_session": "AVG(ds.event_count)",
        }[metric]
        unit = date_trunc(granularity, "ds.start_time", dialect)
        timeout = db.get_session_timeout_minutes()
        sessions = session_ctes(timeout, dialect, events_prefilter=between)
        # A session that is already open at the start does not start in the period.
        since = db.moment(period.start - timedelta(minutes=timeout))
        params = [since, end, *filter_params, start, end]
        who = ""
        if filter_clauses:
            who = f"AND ds.user_id IN (SELECT DISTINCT user_id FROM events {between})"
            params += in_period
        figures = f"""
            SELECT {unit}, {figure} AS {metric}
            FROM derived_sessions ds
            WHERE ds.start_time >= ? AND ds.start_time <= ? {who}
            GROUP BY {unit}
            ORDER BY 1
            """
        return f"WITH {sessions.strip()}\n{cleandoc(figures)}", params

    unit = "day" if granularity == "hour" else granularity
    first_unit = _trunc_to_bucket(first_day, unit)

    if metric == "new_users":
        unit_of = db.first_day(unit, "first_time")
        query = f"""
            SELECT {unit_of} AS {unit}, COUNT(*) AS new_users
            FROM (
                SELECT user_id, MIN(timestamp) AS first_time
                FROM events
                {where()}
                GROUP BY user_id
            ) AS people
            WHERE first_time >= ? AND first_time <= ?
            GROUP BY {unit_of}
            ORDER BY 1
            """
        return query, [*filter_params, start, end]

    unit_of = db.first_day(unit, "timestamp")

    if metric in ("returning_users", "resurrected_users"):
        # A row for each person and unit, and one for all they did before the period.
        long_ago = db.get_resurrection_window_days()
        known, since, sign = where("timestamp <= ?"), [], ">"
        if metric == "returning_users":
            known, sign = between, "<="
            since = [db.moment(f"{first_day - timedelta(days=long_ago)} 00:00:00")]
        starts, cut = unit, []
        if first_unit < first_day:
            starts = f"CASE WHEN {unit} < DATE(?) THEN DATE(?) ELSE {unit} END"
            cut = [str(first_day)] * 2
        in_order = "PARTITION BY user_id ORDER BY last_time"
        days_away = date_diff_days("DATE(time_before)", "first_day", dialect)
        query = f"""
            WITH user_{unit}s AS (
                SELECT user_id, {unit}, MAX(timestamp) AS last_time
                FROM (
                    SELECT
                        user_id,
                        timestamp,
                        CASE WHEN timestamp >= ? THEN {unit_of} END AS {unit}
                    FROM events
                    {known}
                ) AS visits
                GROUP BY user_id, {unit}
            ),
            user_gaps AS (
                SELECT
                    {unit},
                    {starts} AS first_day,
                    ROW_NUMBER() OVER ({in_order}) AS nth_time,
                    MAX(last_time) OVER (
                        {in_order}
                        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
                    ) AS time_before
                FROM user_{unit}s
            )
            SELECT {unit}, COUNT(*) AS {metric}
            FROM user_gaps
            WHERE {unit} IS NOT NULL AND nth_time > 1 AND {days_away} {sign} ?
            GROUP BY {unit}
            ORDER BY {unit}
            """
        return query, [start, *since, end, *filter_params, *cut, long_ago]

    if metric in ("churned_users", "retention_rate"):
        # The people of a unit count for the one after it: did they come back then?
        after = db.first_day(unit, db.add_days(unit, str(A_UNIT_LATER[unit])))
        in_order, clause = db.window(
            "in_order", f"PARTITION BY user_id ORDER BY {unit}"
        )
        came_back = (
            f"SUM(CASE WHEN next_visit = next_{unit} THEN next_in_period ELSE 0 END)"
        )
        figure = {
            "churned_users": f"COUNT(*) - {came_back}",
            "retention_rate": f"1.0 * {came_back} / COUNT(*)",
        }[metric]
        query = f"""
            WITH user_{unit}s AS (
                SELECT
                    user_id,
                    {unit_of} AS {unit},
                    MAX(CASE WHEN timestamp >= ? THEN 1 ELSE 0 END) AS in_period
                FROM events
                {between}
                GROUP BY user_id, {unit_of}
            ),
            user_returns AS (
                SELECT
                    {after} AS next_{unit},
                    {db.lead(unit, 1, in_order)} AS next_visit,
                    {db.lead("in_period", 1, in_order)} AS next_in_period
                FROM user_{unit}s {clause}
            )
            SELECT next_{unit} AS {unit}, {figure} AS {metric}
            FROM user_returns
            WHERE next_{unit} <= ?
            GROUP BY next_{unit}
            ORDER BY 1
            """
        unit_before = _trunc_to_bucket(first_unit - timedelta(days=1), unit)
        since = db.moment(f"{unit_before} 00:00:00")
        return query, [start, since, end, *filter_params, str(last_day)]

    if metric in ("avg_active_days", "power_users"):
        figure, params = "AVG(active_days)", in_period
        if metric == "power_users":
            figure = "SUM(CASE WHEN active_days >= ? THEN 1 ELSE 0 END)"
            params = [db.get_power_user_threshold_days(), *in_period]
        query = f"""
            SELECT {unit}, {figure} AS {metric}
            FROM (
                SELECT
                    user_id,
                    {unit_of} AS {unit},
                    COUNT(DISTINCT DATE(timestamp)) AS active_days
                FROM events
                {between}
                GROUP BY user_id, {unit_of}
            ) AS people
            GROUP BY {unit}
            ORDER BY {unit}
            """
        return query, params

    if metric == "wau":
        # An active day counts for itself (n = 0) and for the six days after it: so a
        # day without anybody has its figure too.
        numbers = " UNION ALL ".join(f"SELECT {n} AS n" for n in range(7))
        since = db.moment(f"{first_day - timedelta(days=6)} 00:00:00")
        params = [since, end, *filter_params, str(first_day), str(last_day)]
        ends_a_unit = ""
        if unit != "day":
            after = db.add_days("last_day", "1")
            ends_a_unit = f"AND (last_day = ? OR {db.first_day(unit, after)} = {after})"
            params.append(str(last_day))
        unit_of = db.first_day(unit, "last_day")
        query = f"""
            SELECT {unit_of} AS {unit}, COUNT(DISTINCT user_id) AS wau
            FROM (
                SELECT user_id, {db.add_days("active_day", "n")} AS last_day
                FROM (
                    SELECT DISTINCT user_id, DATE(timestamp) AS active_day
                    FROM events
                    {between}
                ) AS user_days
                CROSS JOIN ({numbers}) AS days_after
            ) AS people
            WHERE last_day >= ? AND last_day <= ? {ends_a_unit}
            GROUP BY {unit_of}
            ORDER BY 1
            """
        return query, params

    # DAU / MAU goes day by day: each one looks at the 30 days that end with it.
    days_ago = date_diff_days("w.d", "t.d", dialect)
    query = f"""
        WITH user_days AS (
            SELECT DISTINCT user_id, DATE(timestamp) AS d
            FROM events
            {between}
        )
        SELECT
            t.d,
            1.0 * COUNT(DISTINCT CASE WHEN t.d = w.d THEN w.user_id END)
                / COUNT(DISTINCT w.user_id) AS dau_mau_ratio
        FROM (
            SELECT DISTINCT d FROM user_days
            WHERE d >= ? AND d <= ?
        ) t
        JOIN user_days w ON 1 = 1 -- ClickHouse cannot join on an inequality
        WHERE {days_ago} BETWEEN 0 AND 29
        GROUP BY t.d
        ORDER BY t.d
        """
    since = db.moment(f"{first_day - timedelta(days=29)} 00:00:00")
    return query, [since, end, *filter_params, str(first_day), str(last_day)]


@router.get("/mission-control/trend")
def get_mission_control_trend(
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    metric: str = Query(..., description="Metric name"),
    granularity: str = Query("day", description="Aggregation granularity"),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of dimension filters"),
) -> dict:
    """Return one figure per unit of time: the ``/metric`` of this unit alone.

    ``dau_mau_ratio`` is the average of its days.
    """
    if metric not in SUPPORTED_METRICS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported metric '{metric}'. Supported: {sorted(SUPPORTED_METRICS)}",
        )
    if granularity not in SUPPORTED_GRANULARITIES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported granularity '{granularity}'. "
            f"Supported: {', '.join(SUPPORTED_GRANULARITIES)}",
        )

    cached = query_cache.get(
        db.connection_id, "mc_trend", metric, granularity, start_date, end_date, filters
    )
    if cached is not None:
        return cached

    if start_date and end_date:
        period, filter_clauses, filter_params = _parse_request_params(
            start_date, end_date, filters, db
        )
    else:
        # All-time: derive date range from the data itself
        filter_clauses, filter_params = [], []
        if filters:
            try:
                filter_clauses, filter_params = db.build_filter_clauses(
                    json.loads(filters)
                )
            except json.JSONDecodeError:
                raise HTTPException(
                    status_code=400, detail="Invalid filters JSON."
                ) from None
        bounds_where = (
            ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""
        )
        bounds = (
            "SELECT DATE(MIN(timestamp)), DATE(MAX(timestamp)), COUNT(*) "
            f"FROM events {bounds_where}"
        )
        *days, events = db.execute(bounds, filter_params)[0]
        if not events:
            sql = interpolate_sql(bounds, filter_params)
            return {"sql": sql, "metric": metric, "data": []}
        first, last = (datetime.fromisoformat(str(day)) for day in days)
        period = Period(first, last + timedelta(hours=23, minutes=59, seconds=59))

    query, params = _trend_query(
        db, metric, granularity, period, filter_clauses, filter_params
    )
    decimals = 2 if metric.startswith("avg_") else 4
    figures = {
        str(moment): round(float(figure or 0), decimals)
        for moment, figure in db.execute(query, params)
    }
    if metric not in BY_HOUR:
        # Every unit has a figure, even without anybody.
        days = defaultdict(list)
        for day in period.days():
            days[str(_trunc_to_bucket(day, granularity))].append(str(day))
        if metric == "dau_mau_ratio":
            figures = {
                unit: round(mean(figures.get(day, 0.0) for day in its_days), 4)
                for unit, its_days in days.items()
            }
        figures = {unit: figures.get(unit, 0.0) for unit in days}

    trend_result = {
        "sql": interpolate_sql(cleandoc(query), params),
        "metric": metric,
        "data": [{"date": unit, "value": value} for unit, value in figures.items()],
    }
    query_cache.set(
        db.connection_id,
        trend_result,
        "mc_trend",
        metric,
        granularity,
        start_date,
        end_date,
        filters,
    )
    return trend_result

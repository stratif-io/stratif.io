"""Mission Control API endpoints."""

import json
from collections import defaultdict
from collections.abc import Callable, Iterator
from datetime import date, datetime, time, timedelta
from inspect import cleandoc
from statistics import mean
from typing import Annotated, NamedTuple, NotRequired, TypedDict

from fastapi import APIRouter, Depends, HTTPException, Query

from services.analytics.analyses.units import LATEST
from services.analytics.api.described import Sql, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.sql_builder import date_diff_days, date_trunc
from services.analytics.services.validators import (
    interpolate_sql,
    parse_date,
    to_sql_datetime,
)
from services.analytics.services.views import session_ctes
from services.analytics.services.visits import Visits, count_visits

router = APIRouter(
    prefix="/api", tags=["Overview"], dependencies=[Depends(get_current_user)]
)

# The same query answers the three of them.
ABOUT_VISITS: dict[str, Callable[[Visits], float]] = {
    "total_sessions": lambda visits: visits.number,
    "avg_session_duration_sec": lambda visits: _each(visits.seconds, visits),
    "avg_events_per_session": lambda visits: _each(visits.events, visits),
}


def _each(total: float, visits: Visits) -> float:
    return round(total / visits.number, 2) if visits.number else 0.0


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

    if metric in ABOUT_VISITS:
        visits, sql = count_visits(db, filter_clauses, filter_params, period)
        return ABOUT_VISITS[metric](visits), sql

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

    # The average of its days, the ones that its line draws.
    sql, params = _trend_query(db, metric, "day", period, filter_clauses, filter_params)
    shares = _each_dau_mau(db.execute(sql, params), period)
    value = round(mean(shares.values() or [0]), 4)
    return value, interpolate_sql(cleandoc(sql), params)


def _each_dau_mau(rows: list[tuple], period: Period) -> dict[str, float]:
    """DAU / MAU, each day of the period that has a MAU: somebody came in its 30 days.

    A day without anybody is 0. Before the first event of all, it is not known.
    """
    shares = {str(day): float(share or 0) for day, share in rows}
    known = {
        date.fromisoformat(came) + timedelta(days=later)
        for came in shares
        for later in range(30)
    }
    return {
        str(day): shares.get(str(day), 0.0) for day in period.days() if day in known
    }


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

    if metric in ABOUT_VISITS:
        visits, sql = count_visits(db, filter_clauses, filter_params)
        return ABOUT_VISITS[metric](visits), sql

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

Metric = Annotated[
    str,
    Query(
        description="Which number",
        examples=["unique_users"],
        json_schema_extra={"enum": sorted(SUPPORTED_METRICS)},
    ),
]


@described
class Retained(TypedDict):
    retained_count: int
    """How many of the people of the period before came again."""
    prev_unique_users: int
    """How many people came in the period before."""


@described
class Number(TypedDict):
    metric: str
    """Which number it is."""
    current: float
    """The number, in this period."""
    previous: float | None
    """The same, in the period before, as long. `null` without a period."""
    sql: str | list[str]
    """The queries behind it, with their values."""
    breakdown: NotRequired[Retained]
    """With `retention_rate`: the two numbers of this share."""


@described
class Point(TypedDict):
    date: str
    """The first day of the unit, or its hour."""
    value: float
    """The number, in this unit alone."""


@described
class Curve(TypedDict):
    sql: Sql
    metric: str
    """Which number it is."""
    data: list[Point]
    """The number of each unit, the oldest first."""


@router.get("/mission-control/metric", summary="A number")
def get_mission_control_metric(
    db: EventsDb,
    metric: Metric,
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> Number:
    """One of the numbers of the Overview, and the same in the period before.

    - `unique_users`: people. `total_events`: what they did.
    - `new_users`: those who came for the first time. `returning_users`: those who had
      come in the 30 days before. `resurrected_users`: those who come back after a longer
      break.
    - `churned_users`: those who came in the period before, and not in this one.
      `retention_rate`: the share of the people of the period before who came again, from 0
      to 1.
    - `power_users`: those who came on 4 days or more. `avg_active_days`: on how many days
      somebody came.
    - `wau`: the people of its last 7 days. `dau_mau_ratio`: of the people of 30 days, the
      share who came on a day, from 0 to 1.
    - `total_sessions`: visits. `avg_session_duration_sec`: the seconds of a visit.
      `avg_events_per_session`: what is done in a visit.

    The setup of the connection can change the 30 days of a break, and the 4 days.
    """
    if metric not in SUPPORTED_METRICS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported metric '{metric}'. Supported: {sorted(SUPPORTED_METRICS)}",
        )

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

    all_sqls: list[str] = []
    for s in [current_sql] if isinstance(current_sql, str) else (current_sql or []):
        if s:
            all_sqls.append(s)
    for s in [previous_sql] if isinstance(previous_sql, str) else (previous_sql or []):
        if s:
            all_sqls.append(s)

    return {
        "metric": metric,
        "current": float(current_value),
        "previous": float(previous_value) if previous_value is not None else None,
        "sql": all_sqls if len(all_sqls) > 1 else (all_sqls[0] if all_sqls else ""),
        **({"breakdown": breakdown} if breakdown is not None else {}),
    }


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
        sessions = session_ctes(timeout, db, events_prefilter=between)
        # A session that is already open at the start does not start in the period.
        since = db.moment(period.start - timedelta(minutes=timeout))
        params = [since, end, *filter_params, start, end]
        figures = f"""
            SELECT {unit}, {figure} AS {metric}
            FROM derived_sessions ds
            WHERE ds.start_time >= ? AND ds.start_time <= ?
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

    # DAU / MAU goes day by day. Who comes one day is among the people of the last 30 days
    # until they come again, which counts them anew, or until 30 days have passed.
    next_day = db.lead("d", 1, "PARTITION BY user_id ORDER BY d")
    query = f"""
        WITH user_days AS (
            SELECT DISTINCT user_id, DATE(timestamp) AS d
            FROM events
            {between} AND user_id IS NOT NULL
        ),
        stays AS (
            SELECT d, {next_day} AS next_d, {db.add_days("d", "30")} AS month_later
            FROM user_days
        ),
        changes AS (
            SELECT d AS day, 1 AS came, 1 AS more FROM stays
            UNION ALL
            SELECT
                CASE
                    WHEN next_d > d AND next_d < month_later THEN next_d
                    ELSE month_later
                END,
                0,
                -1
            FROM stays
        ),
        days AS (
            SELECT day, SUM(came) AS dau, SUM(more) AS more_people
            FROM changes
            GROUP BY day
        ),
        months AS (
            SELECT day, dau, SUM(more_people) OVER (ORDER BY day) AS mau
            FROM days
        )
        -- Before the period, only who came is known: their own month is not read.
        SELECT day, CASE WHEN day >= ? THEN 1.0 * dau / mau END AS dau_mau_ratio
        FROM months
        WHERE dau > 0
        ORDER BY day
        """
    since = db.moment(f"{first_day - timedelta(days=29)} 00:00:00")
    return query, [since, end, *filter_params, str(first_day)]


@router.get("/mission-control/trend", summary="A number over time")
def get_mission_control_trend(
    db: EventsDb,
    metric: Metric,
    granularity: str = Query(
        "day",
        description="The unit",
        json_schema_extra={"enum": [*SUPPORTED_GRANULARITIES]},
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
) -> Curve:
    """One of the numbers of the Overview, for each day, week or month alone.

    `/api/mission-control/metric` says what each number is. `dau_mau_ratio` is the average
    of its days.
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
        today = datetime.combine(date.today(), time())
        first, last = (
            day if day.date() <= LATEST else today
            for day in map(datetime.fromisoformat, map(str, days))
        )
        period = Period(first, last + timedelta(hours=23, minutes=59, seconds=59))

    query, params = _trend_query(
        db, metric, granularity, period, filter_clauses, filter_params
    )
    decimals = 2 if metric.startswith("avg_") else 4
    rows = db.execute(query, params)
    if metric == "dau_mau_ratio":
        rows = _each_dau_mau(rows, period).items()
    figures = {
        str(moment): round(float(figure or 0), decimals) for moment, figure in rows
    }
    if metric not in BY_HOUR:
        # Every unit has a figure, even without anybody.
        days = defaultdict(list)
        for day in period.days():
            days[str(_trunc_to_bucket(day, granularity))].append(str(day))
        if metric == "dau_mau_ratio":
            figures = {
                unit: round(
                    mean([figures[d] for d in its_days if d in figures] or [0]), 4
                )
                for unit, its_days in days.items()
            }
        figures = {unit: figures.get(unit, 0.0) for unit in days}

    return {
        "sql": interpolate_sql(cleandoc(query), params),
        "metric": metric,
        "data": [{"date": unit, "value": value} for unit, value in figures.items()],
    }

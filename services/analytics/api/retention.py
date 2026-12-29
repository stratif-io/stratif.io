"""Retention API endpoints."""

from datetime import date, timedelta
from typing import TypedDict

from fastapi import Depends, Query

from services.analytics.api.described import DescribedRouter, Sql, described
from services.analytics.api.events_db import EndDate, EventsDb, Filters, StartDate
from services.analytics.core.auth import get_current_user
from services.analytics.services.sql_builder import (
    date_diff_days,
    date_diff_months,
    date_trunc,
)
from services.analytics.services.validators import (
    interpolate_sql,
    one_of,
    parse_date,
    parse_filters,
)

router = DescribedRouter(
    prefix="/api", tags=["Retention"], dependencies=[Depends(get_current_user)]
)

# How many units a cohort is followed, after the one it arrived in.
MAX_UNITS = {"day": 90, "week": 12, "month": 6, "quarter": 4, "year": 3}
# Months do not have the same length: from there, a unit is counted in months.
DAYS_IN_UNIT = {"day": 1, "week": 7}
MONTHS_IN_UNIT = {"month": 1, "quarter": 3, "year": 12}


def _as_date(value: object) -> date:
    """The day of a date or a timestamp, which SQLite gives as text."""
    return date.fromisoformat(str(value)[:10])


def _start_of_unit(cohort: date, unit: int, granularity: str) -> date:
    """The first day of a unit, 0 being the one that starts on ``cohort``."""
    if granularity in DAYS_IN_UNIT:
        return cohort + timedelta(days=unit * DAYS_IN_UNIT[granularity])
    months = cohort.month - 1 + unit * MONTHS_IN_UNIT[granularity]
    return date(cohort.year + months // 12, months % 12 + 1, 1)


@described
class Cohort(TypedDict):
    cohort_date: str
    """The first day of the unit when these people arrived."""
    cohort_size: int
    """How many they are."""
    people_series: list[int | None]
    """How many of them came in each unit. The first one is the unit of their arrival. It
    goes on for 90 days, 12 weeks, 6 months, 4 quarters or 3 years."""
    retention_series: list[float | None]
    """The same, as a share of the cohort, from 0 to 100."""


@described
class Cohorts(TypedDict):
    sql: Sql
    granularity: str
    """The unit."""
    total_available_cohorts: int
    """How many cohorts there are."""
    data: list[Cohort]
    """The newest cohort first."""


@router.get("/retention", summary="Cohorts")
def get_retention(
    db: EventsDb,
    start_date: StartDate = None,
    end_date: EndDate = None,
    granularity: str = Query(
        "day",
        description="The unit. A cohort is the people who arrived in the same one",
        json_schema_extra={"enum": [*MAX_UNITS]},
    ),
    filters: Filters = None,
) -> Cohorts:
    """How many people come back in each unit after the one they arrived in.

    A cohort is the people whose first event is in the same day, week… The period
    keeps the cohorts that start in it. A time also cuts them by the moment people
    arrived. A unit that is not over has `null`: today, or where the data stops.
    """
    start_date = parse_date(start_date)
    end_date = parse_date(end_date)
    dialect = db.get_dialect()
    gran = one_of("granularity", granularity, MAX_UNITS)

    if gran in DAYS_IN_UNIT:
        distance = date_diff_days("s.cohort_date", "a.activity_date", dialect)
        unit_size = DAYS_IN_UNIT[gran]
    else:
        distance = date_diff_months("s.cohort_date", "a.activity_date", dialect)
        unit_size = MONTHS_IN_UNIT[gran]

    # Dimension filters apply to both the cohort scan and the activity scan.
    filter_clauses: list[str] = []
    filter_params: list = []
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(parse_filters(filters))

    filter_where = ("WHERE " + " AND ".join(filter_clauses)) if filter_clauses else ""

    cohort_day = date_trunc(gran, "first_at", dialect)
    period_clauses: list[str] = []
    period_params: list = []
    for bound, operator in ((start_date, ">="), (end_date, "<=")):
        if not bound:
            continue
        day, _, time = bound.partition("T")
        # The day alone: ClickHouse refuses to compare a date with a time.
        period_clauses.append(f"{cohort_day} {operator} ?")
        period_params.append(day)
        if time:
            period_clauses.append(f"first_at {operator} ?")
            period_params.append(db.moment(f"{day} {time}"))

    period_where = ("WHERE " + " AND ".join(period_clauses)) if period_clauses else ""

    # In the order of the query: first_seen, signups, user_activity.
    params = filter_params + period_params + filter_params
    query = f"""
        WITH first_seen AS (
            SELECT user_id, MIN(timestamp) AS first_at
            FROM events
            {filter_where}
            GROUP BY user_id
        ),
        signups AS (
            SELECT user_id, {cohort_day} AS cohort_date
            FROM first_seen
            {period_where}
        ),
        user_activity AS (
            SELECT DISTINCT
                user_id,
                {date_trunc(gran, "timestamp", dialect)} AS activity_date
            FROM events
            {filter_where}
        ),
        cohort_activity AS (
            SELECT
                s.user_id,
                s.cohort_date,
                FLOOR(({distance}) / {unit_size}) AS unit_since_signup
            FROM signups s
            JOIN user_activity a ON s.user_id = a.user_id
        ),
        cohort_sizes AS (
            SELECT
                cohort_date,
                COUNT(user_id) AS cohort_size
            FROM signups
            GROUP BY cohort_date
        ),
        retention_counts AS (
            SELECT
                ca.cohort_date,
                ca.unit_since_signup,
                COUNT(ca.user_id) AS returning_users
            FROM cohort_activity ca
            GROUP BY ca.cohort_date, ca.unit_since_signup
        )
        SELECT
            cs.cohort_date,
            cs.cohort_size,
            rc.unit_since_signup,
            rc.returning_users,
            (SELECT MAX(timestamp) FROM events) AS last_event
        FROM cohort_sizes cs
        JOIN retention_counts rc ON cs.cohort_date = rc.cohort_date
        ORDER BY cs.cohort_date DESC, rc.unit_since_signup ASC
    """

    rows = db.execute(query, params)
    covered = date.today()  # every day before this one is over, and in the data
    if rows and (last := _as_date(rows[0][4])) < covered:
        covered = last + timedelta(days=1)

    cohorts: dict[date, tuple[int, dict[int, int]]] = {}
    for first_day, size, unit, people, _ in rows:
        _, came_back = cohorts.setdefault(_as_date(first_day), (int(size), {}))
        came_back[int(unit)] = int(people)

    data: list[Cohort] = []
    for cohort, (size, came_back) in cohorts.items():
        series = [
            came_back.get(unit, 0)
            if cohort <= covered and _start_of_unit(cohort, unit + 1, gran) <= covered
            else None
            for unit in range(MAX_UNITS[gran] + 1)
        ]
        data.append(
            {
                "cohort_date": str(cohort),
                "cohort_size": size,
                "people_series": series,
                "retention_series": [
                    None if came is None else round(100 * came / size, 1)
                    for came in series
                ],
            }
        )

    return {
        "sql": interpolate_sql(query, params),
        "granularity": gran,
        "total_available_cohorts": len(data),
        "data": data,
    }

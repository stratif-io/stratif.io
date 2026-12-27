"""Paths API endpoints."""

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user
from services.analytics.services import generate_path_analysis_query
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.first_steps import first_steps
from services.analytics.services.validators import interpolate_sql, parse_date

router = APIRouter(
    prefix="/api", tags=["paths"], dependencies=[Depends(get_current_user)]
)

COMPARISONS = {"gt": ">", "gte": ">=", "lt": "<", "lte": "<="}


def _event_filters_clause(
    event_filters: dict[str, dict[str, Any]], db: AnalyticsDatabase
) -> tuple[str, list]:
    """SQL condition: one of these events, with these properties. And its values."""
    any_of: list[str] = []
    params: list = []
    for event_name, properties in event_filters.items():
        all_of = ["event_name = ?"]
        params.append(event_name)
        for key, value in properties.items():
            clause, values = _property_clause(key, value, db)
            all_of.append(clause)
            params.extend(values)
        any_of.append(f"({' AND '.join(all_of)})")
    return f"({' OR '.join(any_of)})", params


def _property_clause(
    key: str, value: Any, db: AnalyticsDatabase
) -> tuple[str, list[Any]]:
    """SQL condition on a property, and its values.

    ``price`` is equal to the value, or to one of a list, as ``price_in``. ``price_gt``,
    ``_gte``, ``_lt`` and ``_lte`` compare it with a number, ``_like`` with a pattern.
    """
    name, _, ending = key.rpartition("_")
    if ending in COMPARISONS:
        number = db.to_number(db.get_property_expr(name))
        try:
            return f"{number} {COMPARISONS[ending]} ?", [float(value)]
        except (TypeError, ValueError):
            raise HTTPException(400, f"Not a number: {value!r}") from None
    if ending == "like":
        return f"{db.get_property_expr(name)} LIKE ?", [value]
    expr = db.get_property_expr(name if ending == "in" else key)
    if isinstance(value, list):
        return f"{expr} IN ({', '.join('?' * len(value))})", [str(v) for v in value]
    if isinstance(value, bool):
        return f"{expr} = ?", [str(value).lower()]
    if isinstance(value, (int, float)):
        return f"{db.to_number(expr)} = ?", [value]
    return f"{expr} = ?", [value]


@router.get("/path-analysis")
def get_path_analysis(
    db: EventsDb,
    start_event: str | None = Query(None, description="Event paths must start with"),
    end_event: str | None = Query(None, description="Event paths must end with"),
    min_path_length: int = Query(
        2, description="Minimum number of events in path", ge=2, le=20
    ),
    max_path_length: int = Query(
        5, description="Maximum number of events in path", ge=2, le=20
    ),
    max_time_between_events: int | None = Query(
        None, description="Maximum time between events", ge=1
    ),
    time_unit: str = Query("seconds", description="Unit for max_time_between_events"),
    top_n: int = Query(10, description="Number of top paths to return", ge=1, le=100),
    group_by: str = Query(
        "user_id", description="Group paths by user_id or session_id"
    ),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
    event_filters: str | None = Query(None, description="JSON string of event filters"),
) -> dict[str, Any]:
    """The most common paths: how many times, by how many people, in how many seconds.

    A path goes from one session to the next, unless ``group_by`` is ``session_id``.
    """
    start_date = parse_date(start_date)
    end_date = parse_date(end_date)
    if max_path_length < min_path_length:
        return {"error": "max_path_length must be >= min_path_length", "data": []}
    if group_by not in ("user_id", "session_id"):
        return {"error": "group_by must be 'user_id' or 'session_id'", "data": []}
    if time_unit not in ("seconds", "minutes", "hours", "days"):
        return {
            "error": "time_unit must be one of: seconds, minutes, hours, days",
            "data": [],
        }

    date_range: tuple[str, str] | None = None
    if start_date and end_date:
        date_range = (start_date, end_date)
    elif start_date:
        date_range = (start_date, start_date)
    elif end_date:
        date_range = (end_date, end_date)

    parsed_event_filters: dict[str, dict[str, Any]] | None = None
    if event_filters:
        try:
            parsed_event_filters = json.loads(event_filters)
        except json.JSONDecodeError:
            return {"error": "Invalid JSON in event_filters parameter", "data": []}

    conditions, params = db.between(*(date_range or (None, None)))
    if filters:
        clauses, values = db.build_filter_clauses(json.loads(filters))
        conditions += clauses
        params += values
    if parsed_event_filters:
        clause, values = _event_filters_clause(parsed_event_filters, db)
        conditions.append(clause)
        params += values

    query, params = generate_path_analysis_query(
        db,
        conditions,
        params,
        start_event=start_event,
        end_event=end_event,
        max_time_between_events=max_time_between_events,
        time_unit=time_unit,
        min_path_length=min_path_length,
        max_path_length=max_path_length,
        top_n=top_n,
        group_by=group_by,
    )
    data = [
        {
            "path": row[0],
            "path_length": row[1],
            "occurrence_count": row[2],
            "unique_users": row[3],
            "percentage_of_total": float(row[4]),
            "avg_time_to_complete": float(row[5]),
        }
        for row in db.execute(query, params)
    ]

    return {
        "sql": interpolate_sql(query, params),
        "start_event": start_event,
        "end_event": end_event,
        "min_path_length": min_path_length,
        "max_path_length": max_path_length,
        "max_time_between_events": max_time_between_events,
        "time_unit": time_unit,
        "group_by": group_by,
        "date_range": date_range,
        "event_filters": parsed_event_filters,
        "total_paths": len(data),
        "data": data,
    }


@router.get("/path-funnel/first-steps")
def get_first_steps(
    db: EventsDb,
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
) -> dict[str, list[str]]:
    """The steps of a funnel to start with. None when no event leads to another."""
    return {"steps": first_steps(db, start_date)}


@router.get("/path-funnel")
def get_path_funnel(
    db: EventsDb,
    events: str = Query(
        ..., description="Comma-separated list of events in the funnel"
    ),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    device_type: str | None = Query(
        None, description="Filter by device type (Mobile/Desktop)"
    ),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
) -> dict[str, Any]:
    """Calculate conversion funnel for a specific sequence of events.

    Users must complete events in the EXACT order specified. Two events of the same
    moment follow each other, unless they are the same one: once is not twice.
    Uses parameterised queries for all user-supplied scalar values.
    """
    event_list = [e.strip() for e in events.split(",") if e.strip()]
    if len(event_list) < 2:
        return {"error": "At least 2 events are required for a funnel", "data": []}

    # Date / device / dimension filters are collected as (clause, param) pairs
    # so that all values go through parameterised binding — never inline SQL.
    filter_clauses, filter_params = db.between(start_date, end_date)
    if device_type:
        filter_clauses.append("device_type = ?")
        filter_params.append(device_type)
    if filters:
        dim_clauses, dim_params = db.build_filter_clauses(json.loads(filters))
        filter_clauses.extend(dim_clauses)
        filter_params.extend(dim_params)

    extra_sql = (" AND " + " AND ".join(filter_clauses)) if filter_clauses else ""

    cte_parts: list[str] = []
    step_cte_names: list[str] = []
    # All params accumulated for the funnel query (each step re-uses filter_params)
    all_params: list = []

    for i, event_name in enumerate(event_list):
        if i == 0:
            cte_name = f"step{i}"
            cte_parts.append(f"""
            {cte_name} AS (
                SELECT user_id, MIN(timestamp) AS t{i}
                FROM events
                WHERE event_name = ?{extra_sql}
                GROUP BY user_id
            )""")
            all_params.append(event_name)
            all_params.extend(filter_params)
            step_cte_names.append(cte_name)
        else:
            prev_cte = step_cte_names[-1]
            cte_name = f"step{i}"
            after = ">" if event_name in event_list[:i] else ">="
            prev_time_selects = ", ".join(f"prev.t{j}" for j in range(i))
            prev_time_groups = ", ".join(f"prev.t{j}" for j in range(i))
            cte_parts.append(f"""
            {cte_name} AS (
                SELECT
                    prev.user_id,
                    {(prev_time_selects + ", ") if prev_time_selects else ""}MIN(e.timestamp) AS t{i}
                FROM {prev_cte} prev
                JOIN (
                    SELECT user_id, timestamp
                    FROM events
                    WHERE event_name = ?{extra_sql}
                ) e ON prev.user_id = e.user_id
                WHERE e.timestamp {after} prev.t{i - 1}
                GROUP BY prev.user_id{(", " + prev_time_groups) if prev_time_groups else ""}
            )""")
            all_params.append(event_name)
            all_params.extend(filter_params)
            step_cte_names.append(cte_name)

    count_selects = [
        f"(SELECT COUNT(*) FROM {step_cte_names[i]}) AS step{i}_users"
        for i in range(len(event_list))
    ]
    funnel_query = f"WITH {', '.join(cte_parts)} SELECT {', '.join(count_selects)}"
    result = db.execute(funnel_query, all_params)[0]

    occ_query = f"SELECT COUNT(*) FROM events WHERE event_name = ?{extra_sql}"
    occurrences_results = []
    for event_name in event_list:
        occ_params: list = [event_name] + filter_params
        occ_result = db.execute(occ_query, occ_params)
        occurrences_results.append(occ_result[0][0] if occ_result else 0)

    steps_data: list[dict] = []
    for i, event_name in enumerate(event_list):
        users = result[i] if result[i] else 0
        occurrences = occurrences_results[i]
        step_conversion_rate = 100.0
        overall_conversion_rate = 100.0
        prev_users = steps_data[-1]["users"] if steps_data else None

        if prev_users is not None and prev_users > 0:
            step_conversion_rate = round((users / prev_users) * 100, 2)
        if i > 0 and steps_data:
            first_step_users = steps_data[0]["users"]
            if first_step_users > 0:
                overall_conversion_rate = round((users / first_step_users) * 100, 2)

        dropoff_rate = (
            round(100 - step_conversion_rate, 2) if prev_users is not None else 0
        )
        dropoff_users = prev_users - users if prev_users is not None else 0

        steps_data.append(
            {
                "step": i + 1,
                "event": event_name,
                "occurrences": occurrences,
                "users": users,
                "step_conversion_rate": step_conversion_rate,
                "overall_conversion_rate": overall_conversion_rate,
                "dropoff_rate": dropoff_rate,
                "dropoff_users": dropoff_users,
            }
        )

    return {
        "sql": [
            interpolate_sql(funnel_query, all_params),
            interpolate_sql(occ_query, occ_params),
        ],
        "events": event_list,
        "total_steps": len(event_list),
        "data": steps_data,
    }

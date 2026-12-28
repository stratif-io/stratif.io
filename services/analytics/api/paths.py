"""Paths API endpoints."""

import json
import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query

from services.analytics.analyses.funnel import funnel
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
BETWEEN_NAMES = re.compile(r"(?<!\\),")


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
        return f"{db.comparable(db.get_property_expr(name))} LIKE ?", [value]
    expr = db.get_property_expr(name if ending == "in" else key)
    text = db.comparable(expr)
    if isinstance(value, list):
        return f"{text} IN ({', '.join('?' * len(value))})", [str(v) for v in value]
    if isinstance(value, bool):
        return f"{text} = ?", [str(value).lower()]
    if isinstance(value, (int, float)):
        return f"{db.to_number(expr)} = ?", [value]
    return f"{text} = ?", [value]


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
        ...,
        description=r"The events of the funnel: a,b. The comma of a name is written \,",
    ),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    device_type: str | None = Query(
        None, description="Filter by device type (Mobile/Desktop)"
    ),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
    by: Annotated[
        str | None, Query(description="A property, to have a funnel for each value")
    ] = None,
    optional: Annotated[
        str | None,
        Query(description="The numbers of the steps that people can skip: 3 or 2,4"),
    ] = None,
) -> dict[str, Any]:
    """Calculate conversion funnel for a specific sequence of events.

    Users must complete events in the EXACT order specified. Two events of the same
    moment follow each other, unless they are the same one: once is not twice.

    A step can be `optional`: its `users` did it on the way, after the step before and
    before the next one, and `went_on` says how many of them got to this next one. The
    other steps are the same with and without it.

    With `by`, `groups` has the `users` of each step for each value of this property, the
    biggest group first. People are in the group of their first step. `others` adds up
    the values that have no row.
    """
    names = (name.replace(r"\,", ",") for name in BETWEEN_NAMES.split(events))
    event_list = [name.strip() for name in names if name.strip()]
    if len(event_list) < 2:
        return {"error": "At least 2 events are required for a funnel", "data": []}
    conditions = json.loads(filters or "{}")
    return funnel(
        db,
        event_list,
        start_date,
        end_date,
        conditions,
        skipped=_skipped(event_list, optional),
        device_type=device_type,
        by=by,
    )


def _skipped(steps: list[str], numbers: str | None) -> set[int]:
    """The steps that people can skip: each one is between two that nobody can."""
    if not numbers:
        return set()
    try:
        skipped = {int(number) for number in numbers.split(",")}
    except ValueError:
        raise HTTPException(400, f"Not the numbers of steps: {numbers!r}") from None
    for number in skipped:
        is_between = 1 < number < len(steps) and number + 1 not in skipped
        if not is_between or steps[number - 1] == steps[number]:
            raise HTTPException(400, f"Nobody can skip the step {number}")
    return skipped

"""Paths API endpoints."""

import json
import re
from typing import Annotated, Any, NotRequired, TypedDict

from fastapi import APIRouter, Depends, HTTPException, Query

from services.analytics.analyses.funnel import funnel
from services.analytics.api.described import Queries, Sql, described
from services.analytics.api.events_db import (
    EVENT,
    EVENTS,
    PROPERTY,
    EndDate,
    EventsDb,
    Filters,
    StartDate,
)
from services.analytics.core.auth import get_current_user
from services.analytics.services import generate_path_analysis_query
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.first_steps import first_steps
from services.analytics.services.validators import interpolate_sql, parse_date

router = APIRouter(prefix="/api", dependencies=[Depends(get_current_user)])


@described
class Path(TypedDict):
    path: str
    """Its events, one after the other: `Home -> Pricing`."""
    path_length: int
    """How many events it has."""
    occurrence_count: int
    """How many times people followed it."""
    unique_users: int
    """How many people did."""
    percentage_of_total: float
    """Its share of the times of all the paths, from 0 to 100."""
    avg_time_to_complete: float
    """The seconds that it takes, on average."""


@described
class Paths(TypedDict):
    error: NotRequired[str]
    """Why there is no answer."""
    sql: NotRequired[Sql]
    start_event: NotRequired[str | None]
    """What they start with."""
    end_event: NotRequired[str | None]
    """What they end with."""
    min_path_length: NotRequired[int]
    """The fewest events in a path."""
    max_path_length: NotRequired[int]
    """The most events in a path."""
    max_time_between_events: NotRequired[int | None]
    """The longest time from an event to the next."""
    time_unit: NotRequired[str]
    """The unit of this time."""
    group_by: NotRequired[str]
    """Whose events make a path: those of a person, or of a visit."""
    date_range: NotRequired[tuple[str, str] | None]
    """The period."""
    event_filters: NotRequired[dict[str, dict[str, Any]] | None]
    """The events that are kept."""
    total_paths: NotRequired[int]
    """How many paths are here."""
    data: list[Path]
    """The most common one first."""


@described
class FirstSteps(TypedDict):
    steps: list[str]
    """The events, in their order. None when no event leads to another."""


@described
class Step(TypedDict):
    step: int
    """Its number. The first one is 1."""
    event: str
    """What people do."""
    occurrences: int
    """How many times it was done, by anybody."""
    users: int
    """How many people got there, in the order of the funnel."""
    step_conversion_rate: float
    """Their share of the step before, from 0 to 100."""
    overall_conversion_rate: float
    """Their share of the first step, from 0 to 100."""
    dropoff_rate: float
    """The share of those who stopped at the step before, from 0 to 100."""
    dropoff_users: int
    """How many stopped at the step before."""
    optional: NotRequired[bool]
    """People can skip this step."""
    went_on: NotRequired[int]
    """How many of those who did it got to the next one."""


@described
class Going(TypedDict):
    users: list[int]
    """How many got to each step."""
    went_on: NotRequired[list[int | None]]
    """How many did a step that people can skip, then the next one."""


@described
class FunnelGroup(Going):
    value: str | None
    """What the property says of them."""


@described
class OtherGroups(Going):
    groups: int
    """How many groups they are."""


@described
class Apart(TypedDict):
    group: str | None
    """The value of the group."""
    from_step: int
    """The step where they are not like the others. The first one is 1."""
    to_step: int
    """The step that they get to more often, or less."""


@described
class Funnel(TypedDict):
    error: NotRequired[str]
    """Why there is no answer."""
    sql: NotRequired[Queries]
    events: NotRequired[list[str]]
    """The steps."""
    total_steps: NotRequired[int]
    """How many steps there are."""
    data: list[Step]
    """The people of each step."""
    groups: NotRequired[list[FunnelGroup]]
    """With `by`: the people of each value. The biggest group first."""
    others: NotRequired[OtherGroups | None]
    """The groups that have no row, together."""
    compared: NotRequired[int]
    """How many groups have enough people to compare them with the others."""
    apart: NotRequired[list[Apart]]
    """What sets a group apart from the others, the most certain first."""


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


@router.get(
    "/path-analysis",
    tags=["Behavior"],
    summary="The most common paths",
    response_model=Paths,
)
def get_path_analysis(
    db: EventsDb,
    start_event: str | None = Query(
        None, description="What the paths start with", json_schema_extra=EVENT
    ),
    end_event: str | None = Query(
        None, description="What the paths end with", json_schema_extra=EVENT
    ),
    min_path_length: int = Query(
        2, description="The fewest events in a path", ge=2, le=20
    ),
    max_path_length: int = Query(
        5, description="The most events in a path", ge=2, le=20
    ),
    max_time_between_events: int | None = Query(
        None, description="The longest time from an event to the next", ge=1
    ),
    time_unit: str = Query(
        "seconds",
        description="The unit of this time",
        json_schema_extra={"enum": ["seconds", "minutes", "hours", "days"]},
    ),
    top_n: int = Query(10, description="How many paths", ge=1, le=100),
    group_by: str = Query(
        "user_id",
        description="Whose events make a path: those of a person, or of a visit",
        json_schema_extra={"enum": ["user_id", "session_id"]},
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
    filters: Filters = None,
    event_filters: str | None = Query(
        None,
        description='Only these events, as JSON: `{"purchase": {"price_gt": 100}}`',
    ),
) -> dict[str, Any]:
    """What people do one thing after the other: how many times, and in how long.

    A path goes on from a visit to the next one, unless `group_by` is `session_id`.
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


@router.get(
    "/path-funnel/first-steps",
    tags=["Conversion"],
    summary="The steps to start with",
)
def get_first_steps(db: EventsDb, start_date: StartDate = None) -> FirstSteps:
    """Events that often follow each other: the steps of a first funnel."""
    return {"steps": first_steps(db, start_date)}


@router.get(
    "/path-funnel", tags=["Conversion"], summary="A funnel", response_model=Funnel
)
def get_path_funnel(
    db: EventsDb,
    events: str = Query(
        ...,
        description=r"The steps: `signup,purchase`. The comma of a name is written `\,`",
        json_schema_extra=EVENTS,
    ),
    start_date: StartDate = None,
    end_date: EndDate = None,
    device_type: str | None = Query(
        None, description="Only this value of a column `device_type`"
    ),
    filters: Filters = None,
    by: Annotated[
        str | None,
        Query(
            description="A property, to have a funnel for each of its values",
            json_schema_extra=PROPERTY,
        ),
    ] = None,
    optional: Annotated[
        str | None,
        Query(
            description="The numbers of the steps that people can skip: `3`, or `2,4`"
        ),
    ] = None,
) -> dict[str, Any]:
    """How many people do some events in this order, and where the others stop.

    What they do in between does not matter. Two events of the same moment follow each
    other, unless they are the same one: once is not twice.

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

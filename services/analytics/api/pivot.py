"""Pivot API endpoints: figures by any dimension, in rows and in columns."""

import json
import re
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query

from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.services.sql_builder import date_trunc, extract_hour
from services.analytics.services.validators import interpolate_sql

router = APIRouter(
    prefix="/api", tags=["pivot"], dependencies=[Depends(get_current_user)]
)


# The average of the versions 5.1 and 5.2 says nothing, nor the sum of two IDs.
NAMED_IN_DIGITS = re.compile(
    r"(?i:(?<!con)version|(^|[ _-])(id|zip|code|phone)$)|[a-z]Id$"
)

# The dimensions of every connection. The others are its properties.
AVAILABLE_DIMENSIONS = {
    "event_name": "Event Name",
    "date": "Date",
    "week": "Week",
    "hour": "Hour of Day",
    "day_of_week": "Day of Week",
    "user_id": "User ID",
    "month": "Month",
    "quarter": "Quarter",
    "year": "Year",
    "hour_bucket": "Hour (truncated)",
}


def _get_dim_expr(field: str, db: AnalyticsDatabase) -> str:
    """Return the SQL expression for a dimension field."""
    dialect = db.get_dialect()
    match field:
        case "event_name":
            return "event_name"
        case "day_of_week":
            return db.extract_day_of_week("timestamp")
        case "user_id":
            return "user_id"
        case "date":
            return date_trunc("day", "timestamp", dialect)
        case "week":
            return date_trunc("week", "timestamp", dialect)
        case "hour":
            return extract_hour("timestamp", dialect)
        case "month":
            return date_trunc("month", "timestamp", dialect)
        case "quarter":
            return date_trunc("quarter", "timestamp", dialect)
        case "year":
            return date_trunc("year", "timestamp", dialect)
        case "hour_bucket":
            return date_trunc("hour", "timestamp", dialect)
        case _:
            return db.get_property_expr(field)


@router.get("/pivot/options")
def get_pivot_options(
    db: EventsDb,
) -> dict:
    """Get available dimensions, measures, and filter options for pivot table."""
    events = db.execute("SELECT DISTINCT event_name FROM events ORDER BY event_name")
    custom_props = db.get_custom_properties()
    custom_dimensions = {
        p["name"]: p["name"].replace("_", " ").title() for p in custom_props
    }
    dimensions = {**AVAILABLE_DIMENSIONS, **custom_dimensions}
    category_map = {p["name"]: p.get("category") for p in custom_props}
    # A prop is numeric if explicitly typed as 'number', OR if one of the first events has a number.
    # Check all candidate props in a single query to avoid N round-trips.
    custom_prop_exprs = db.get_custom_prop_exprs()
    candidates = [
        p
        for p in custom_props
        if p.get("name")
        and not NAMED_IN_DIGITS.search(p["name"])
        and p.get("type") != "number"
        and custom_prop_exprs.get(p["name"])
    ]
    numeric_names: set[str] = {
        p["name"] for p in custom_props if p.get("type") == "number"
    }
    if candidates:
        cast_cols = ", ".join(
            f"MAX({db.to_number(custom_prop_exprs[p['name']])})" for p in candidates
        )
        try:
            row = db.execute(
                f"SELECT {cast_cols} "
                "FROM (SELECT * FROM events LIMIT 500) AS first_events"
            )
            if row:
                for i, p in enumerate(candidates):
                    if row[0][i] is not None:
                        numeric_names.add(p["name"])
        except Exception:
            pass
    numeric_dimensions = [
        {
            "value": p["name"],
            "label": p["name"].replace("_", " ").title(),
            "category": p.get("category"),
        }
        for p in custom_props
        if p.get("name") in numeric_names
    ]
    result = {
        "dimensions": [
            {"value": k, "label": v, "category": category_map.get(k)}
            for k, v in dimensions.items()
        ],
        "measures": [
            {"value": "count_events", "label": "Event Count"},
            {"value": "unique_users", "label": "Unique Users"},
        ],
        "numeric_dimensions": numeric_dimensions,
        "event_names": [row[0] for row in events],
    }
    return result


@router.get("/pivot")
def get_pivot(
    db: EventsDb,
    row_dimensions: str = Query(
        "", description="Comma-separated list of row dimensions (optional)"
    ),
    column_dimensions: str = Query(
        "", description="Comma-separated list of column dimensions (optional)"
    ),
    measures: str = Query(
        ..., description="Comma-separated list of measures (count_events, unique_users)"
    ),
    start_date: str | None = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="End date (YYYY-MM-DD)"),
    event_filter: str | None = Query(None, description="Filter by event name"),
    filters: str | None = Query(
        None, description="JSON dict of active dimension filters"
    ),
    limit: int | None = Query(
        None,
        ge=1,
        le=10000,
        description="Only the rows with the highest first measure. "
        "Not used with column dimensions",
    ),
) -> dict:
    row_dims = [d.strip() for d in row_dimensions.split(",") if d.strip()]
    col_dims = [d.strip() for d in column_dimensions.split(",") if d.strip()]
    measure_list = [m.strip() for m in measures.split(",") if m.strip()]

    if not measure_list:
        return {"error": "At least one measure is required", "data": []}

    custom_props = db.get_custom_properties()

    def is_known(dim: str) -> bool:
        return dim in AVAILABLE_DIMENSIONS or db.has_property(dim)

    invalid_row_dims = [d for d in row_dims if not is_known(d)]
    invalid_col_dims = [d for d in col_dims if not is_known(d)]
    if invalid_row_dims:
        return {"error": f"Invalid row dimensions: {invalid_row_dims}", "data": []}
    if invalid_col_dims:
        return {
            "error": f"Invalid column dimensions: {invalid_col_dims}",
            "data": [],
        }

    all_prop_names = set(AVAILABLE_DIMENSIONS.keys()) | {
        p["name"] for p in custom_props if p.get("name")
    }
    numeric_prop_names = {p["name"] for p in custom_props if p.get("name")}
    NUMERIC_AGGS = {"sum", "avg", "min", "max"}
    COUNT_AGGS = {"count", "count_distinct"}

    def parse_measure(m: str) -> tuple | None:
        """Return (agg, field) for 'agg:field' expressions, else None."""
        if ":" in m:
            parts = m.split(":", 1)
            if len(parts) == 2:
                return parts[0].lower(), parts[1]
        return None

    valid_base_measures = {"count_events", "unique_users"}
    invalid_measures = []
    for m in measure_list:
        parsed = parse_measure(m)
        if (
            m in valid_base_measures
            or parsed
            and parsed[0] in COUNT_AGGS
            and parsed[1] in all_prop_names
            or parsed
            and parsed[0] in NUMERIC_AGGS
            and parsed[1] in numeric_prop_names
        ):
            continue
        else:
            invalid_measures.append(m)

    if invalid_measures:
        return {"error": f"Invalid measures: {invalid_measures}", "data": []}

    where_clauses, params = db.between(start_date, end_date)
    if event_filter:
        where_clauses.append("event_name = ?")
        params.append(event_filter)
    if filters:
        filter_clauses, filter_params = db.build_filter_clauses(json.loads(filters))
        where_clauses.extend(filter_clauses)
        params.extend(filter_params)

    where_clause = "WHERE " + " AND ".join(where_clauses) if where_clauses else ""

    def get_measure_expr(measure: str) -> str:
        if measure == "count_events":
            return "COUNT(*)"
        if measure == "unique_users":
            return "COUNT(DISTINCT user_id)"
        parsed = parse_measure(measure)
        if parsed and parsed[0] != "count":
            agg, field = parsed
            field_expr = _get_dim_expr(field, db)
            if agg == "count_distinct":
                return f"COUNT(DISTINCT {field_expr})"
            return f"{agg.upper()}({db.to_number(field_expr)})"
        return "COUNT(*)"

    def measure_alias(measure: str) -> str:
        parsed = parse_measure(measure)
        return f"{parsed[0]}_{parsed[1]}" if parsed else measure

    all_dims = row_dims + col_dims
    dim_exprs = [_get_dim_expr(dim, db) for dim in all_dims]
    select_parts = [
        # "$email_field": not every engine takes the sign in a name.
        f"{expr} AS {db.quote(dim.lstrip('$'))}"
        for expr, dim in zip(dim_exprs, all_dims, strict=True)
    ]
    select_parts += [
        f"{get_measure_expr(m)} AS {db.quote(measure_alias(m))}" for m in measure_list
    ]

    if all_dims:
        group_by_clause = "GROUP BY " + ", ".join(dim_exprs)
        # A row without a value comes last.
        order_by_clause = (
            f"ORDER BY {db.quote(measure_alias(measure_list[0]))} DESC NULLS LAST"
        )
    else:
        group_by_clause = ""
        order_by_clause = ""

    if limit and row_dims and not col_dims:
        # Equal rows keep the same order.
        order_by_clause += f", {', '.join(dim_exprs)} LIMIT ?"
        params.append(limit)

    query = f"""
        SELECT {", ".join(select_parts)}
        FROM events
        {where_clause}
        {group_by_clause}
        {order_by_clause}
    """
    result = db.execute(query, params)

    data = []
    for row in result:
        record: dict = {}
        for i, dim in enumerate(all_dims):
            val = row[i]
            record[dim] = val.isoformat() if isinstance(val, datetime) else val
        for i, measure in enumerate(measure_list):
            record[measure_alias(measure)] = row[len(all_dims) + i]
        data.append(record)

    if not col_dims:
        return {
            "sql": interpolate_sql(query, params),
            "dimensions": row_dims,
            "column_dimensions": [],
            "measures": measure_list,
            "data": data,
            "pivoted": False,
        }

    # Pivot when column dimensions are requested
    def column_of(record: dict) -> tuple:
        return tuple("-" if record[dim] is None else record[dim] for dim in col_dims)

    def value_of(record: dict | None, measure: str) -> Any:
        """No event counts for 0, but has no price."""
        if record is None:
            parsed = parse_measure(measure)
            return None if parsed and parsed[0] in NUMERIC_AGGS else 0
        return record[measure_alias(measure)]

    columns = sorted({column_of(record) for record in data})
    rows: dict[tuple, dict] = {}
    for record in data:
        row_key = tuple(record[dim] for dim in row_dims)
        rows.setdefault(row_key, {})[column_of(record)] = record
    pivoted_data = [
        {
            **dict(zip(row_dims, row_key, strict=True)),
            **{
                "_".join(str(part) for part in (*column, measure)): value_of(
                    row.get(column), measure
                )
                for column in columns
                for measure in measure_list
            },
        }
        for row_key, row in rows.items()
    ]
    column_headers = [dict(zip(col_dims, column, strict=True)) for column in columns]

    return {
        "sql": interpolate_sql(query, params),
        "dimensions": row_dims,
        "column_dimensions": col_dims,
        "column_headers": column_headers,
        "measures": measure_list,
        "data": pivoted_data,
        "pivoted": True,
    }

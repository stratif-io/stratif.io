"""Schema detection endpoint for the Connections API."""

import difflib
import re
from typing import Annotated, Literal, TypedDict

from fastapi import HTTPException, Query
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from services.analytics.api.described import DescribedRouter, described
from services.analytics.backends._utils import validate_identifier
from services.analytics.backends.base import SchemaInfo
from services.analytics.product_db.deps import DBSession
from services.analytics.product_db.models import ConnectionSchemaConfig
from services.analytics.services.analytics_db import source_of_events
from services.analytics.services.categories import infer_category

from .browse import Columns
from .warehouse import ConnectionId, explained, get_warehouse

router = DescribedRouter()


_KNOWN_USER_ID_COLS = ("user_id", "userid", "user", "account_id", "customer_id", "uid")
_KNOWN_TIMESTAMP_COLS = (
    "timestamp",
    "ts",
    "created_at",
    "event_time",
    "time",
    "datetime",
    "date",
)
_KNOWN_EVENT_NAME_COLS = ("event_name", "event", "action", "event_type", "name", "type")
_KNOWN_EMAIL_COLS = ("email", "user_email", "email_address", "e_mail")
_KNOWN_FIRST_NAME_COLS = ("first_name", "firstname", "fname", "given_name")
_KNOWN_LAST_NAME_COLS = ("last_name", "lastname", "lname", "surname", "family_name")
_KNOWN_DOB_COLS = ("date_of_birth", "dob", "birth_date", "birthdate", "birthday")
_KNOWN_PHONE_COLS = ("phone", "phone_number", "mobile", "mobile_number", "telephone")


def _normalize(name: str) -> str:
    """Lowercase + split camelCase/PascalCase into snake_case for comparison."""
    s = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
    return s.lower()


def _tokens(name: str) -> set[str]:
    """Split a (possibly snake_case / camelCase / dotted) name into lowercase tokens."""
    normalized = _normalize(name)
    return set(filter(None, re.split(r"[._\-\s]", normalized)))


def _best_match(
    col_names: list[str], aliases: tuple[str, ...], threshold: float = 0.80
) -> str | None:
    """Return the best-matching column name for the given aliases, or None.

    Priority:
    1. Exact match (case-insensitive)
    2. Normalised exact match (handles camelCase vs snake_case)
    3. Token overlap — alias tokens must overlap with column tokens (avoids
       false positives like "ts" matching "traits" via character substring)
    4. Fuzzy match via difflib with the given similarity threshold
    """
    col_lower: dict[str, str] = {c.lower(): c for c in col_names}
    col_norm: dict[str, str] = {_normalize(c): c for c in col_names}

    # 1. Exact (case-insensitive)
    for alias in aliases:
        if alias in col_lower:
            return col_lower[alias]

    # 2. Normalised exact (camelCase / PascalCase tolerance)
    for alias in aliases:
        norm = _normalize(alias)
        if norm in col_norm:
            return col_norm[norm]

    # 3. All alias tokens must be present in column tokens (subset check).
    # This avoids false positives like "user_email" matching "is_returning_user"
    # via the shared "user" token.
    for alias in aliases:
        alias_toks = _tokens(alias)
        for col_l, col_orig in col_lower.items():
            if alias_toks <= _tokens(col_l):  # subset, not intersection
                return col_orig

    # 4. Fuzzy similarity
    all_lower = list(col_lower.keys())
    for alias in aliases:
        matches = difflib.get_close_matches(alias, all_lower, n=1, cutoff=threshold)
        if matches:
            return col_lower[matches[0]]

    return None


_FIELD_ALIASES: dict[str, tuple[str, ...]] = {
    "user_id_field": _KNOWN_USER_ID_COLS,
    "timestamp_field": _KNOWN_TIMESTAMP_COLS,
    "event_name_field": _KNOWN_EVENT_NAME_COLS,
    "email_field": _KNOWN_EMAIL_COLS,
    "first_name_field": _KNOWN_FIRST_NAME_COLS,
    "last_name_field": _KNOWN_LAST_NAME_COLS,
    "date_of_birth_field": _KNOWN_DOB_COLS,
    "phone_field": _KNOWN_PHONE_COLS,
}


def _suggest_fields(columns: list[dict]) -> dict[str, str]:
    col_names = [c["name"] for c in columns]
    suggestions: dict[str, str] = {}
    used: set[str] = set()
    for field_key, aliases in _FIELD_ALIASES.items():
        available = [c for c in col_names if c not in used]
        match = _best_match(available, aliases)
        if match:
            suggestions[field_key] = match
            used.add(match)
    return suggestions


def _infer_type(sql_type: str) -> str:
    t = sql_type.upper()
    if any(
        x in t
        for x in (
            "INT",
            "FLOAT",
            "DOUBLE",
            "DECIMAL",
            "NUMERIC",
            "REAL",
            "HUGEINT",
            "BIGINT",
            "SMALLINT",
            "TINYINT",
        )
    ):
        return "number"
    if "BOOL" in t:
        return "boolean"
    if any(x in t for x in ("TIMESTAMP", "DATE", "TIME")):
        return "timestamp"
    return "string"


def _parse_struct_fields(sql_type: str, prefix: str = "") -> list[dict]:
    inner = sql_type.strip()
    if inner.upper().startswith("STRUCT<") and inner.endswith(">"):
        inner = inner[7:-1]
    else:
        return []
    results: list[dict] = []
    depth = 0
    current = ""
    for ch in inner:
        if ch in ("<", "("):
            depth += 1
            current += ch
        elif ch in (">", ")"):
            depth -= 1
            current += ch
        elif ch == "," and depth == 0:
            _parse_struct_field(current.strip(), prefix, results)
            current = ""
        else:
            current += ch
    if current.strip():
        _parse_struct_field(current.strip(), prefix, results)
    return results


def _parse_struct_field(field_def: str, prefix: str, results: list) -> None:
    colon = field_def.find(":")
    if colon < 0:
        return
    name = field_def[:colon].strip().strip("`")
    type_str = field_def[colon + 1 :].strip()
    path = f"{prefix}.{name}" if prefix else name
    upper = type_str.upper()
    if upper.startswith("STRUCT<"):
        nested = _parse_struct_fields(type_str, path)
        results.extend(
            nested if nested else [{"name": name, "path": path, "type": "string"}]
        )
    else:
        results.append({"name": name, "path": path, "type": _infer_type(upper)})


def assign_categories(proposed: list[dict]) -> list[dict]:
    """Return a copy of proposed custom properties with `category` set."""
    return [{**p, "category": infer_category(p["name"])} for p in proposed]


@router.get("/{conn_id}/schema/columns", summary="The columns of the events")
async def list_event_columns(conn_id: ConnectionId, session: DBSession) -> Columns:
    """Every column that a setup can use: those of its table, or of its query."""
    warehouse = await get_warehouse(conn_id, session)
    saved = await session.execute(
        select(
            ConnectionSchemaConfig.events_table, ConnectionSchemaConfig.events_query
        ).where(ConnectionSchemaConfig.connection_id == conn_id)
    )
    table, query = saved.one_or_none() or ("events", "")
    source = source_of_events(warehouse.backend, table, query)

    def read() -> list[str]:
        backend = warehouse.backend
        with explained("Reading the columns"), warehouse.connect_alone() as conn:
            listed = [] if query else backend.get_columns_for_browse(conn, table)
            # Nothing is listed of a table that cannot be read: this one says why.
            everything = f"SELECT * FROM {source} LIMIT 0"
            return listed or backend.execute_with_columns(conn, everything, None)[0]

    return {"columns": await run_in_threadpool(read)}


@described
class DetectedColumn(TypedDict):
    name: str
    """Its name."""
    type: str
    """Its type, in the words of the database."""


@described
class DetectedProperty(TypedDict):
    name: str
    """What to call it."""
    path: str
    """Where it is: a column, or a path inside a JSON."""
    type: Literal["string", "number", "boolean", "timestamp"]
    """What it holds."""
    category: str
    """What it is about: `geography`, `device`, `marketing`…"""


@described
class Detected(TypedDict):
    tables: list[str]
    """The tables that it sees."""
    events_table: str | None
    """The one that these columns are from."""
    columns: list[DetectedColumn]
    """The columns of this table."""
    suggestions: dict[str, str]
    """The columns that look right for the setup: `{"user_id_field": "user_id"}`."""
    proposed_custom_properties: list[DetectedProperty]
    """What else could be known of an event."""


@router.get(
    "/{conn_id}/schema/detect",
    summary="The columns that look right",
    response_model=Detected,
)
async def detect_schema(
    conn_id: ConnectionId,
    session: DBSession,
    events_table: Annotated[
        str | None, Query(description="The table of the events", examples=["events"])
    ] = None,
):
    """Guesses who, when and what in the columns of one table.

    `/discover` also looks in the others, and knows the tables of some tools.
    """
    try:
        validate_identifier(events_table, label="events_table")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    warehouse = await get_warehouse(conn_id, session)

    def detect() -> SchemaInfo:
        with warehouse.connect_alone() as conn:
            return warehouse.backend.detect_schema(conn, events_table)

    try:
        info = await run_in_threadpool(detect)
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Schema detection failed: {exc}"
        ) from exc

    # Augment backend suggestions with fuzzy user-identity detection.
    # The backend only detects user_id / event_name / timestamp from top-level columns.
    # Run the full fuzzy _suggest_fields against both top-level columns AND any
    # expanded struct/JSON paths in proposed_custom_properties (e.g. traits.email).
    all_cols = [{"name": c.name, "type": c.type} for c in info.columns] + [
        {"name": p["path"], "type": p["type"]} for p in info.proposed_custom_properties
    ]
    fuzzy_suggestions = _suggest_fields(all_cols)
    # Backend exact matches take priority; fill in any fields the backend missed
    merged_suggestions = {**fuzzy_suggestions, **info.suggestions}

    return {
        "tables": info.tables,
        "events_table": info.events_table,
        "columns": [{"name": c.name, "type": c.type} for c in info.columns],
        "suggestions": merged_suggestions,
        "proposed_custom_properties": assign_categories(
            info.proposed_custom_properties
        ),
    }

"""Query Studio API — executes arbitrary SQL against the active connection."""

import re
import time

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user

router = APIRouter(
    prefix="/api",
    tags=["query-studio"],
    dependencies=[Depends(get_current_user)],
)


class QueryStudioRequest(BaseModel):
    sql: str


class QueryStudioResponse(BaseModel):
    columns: list[str]
    rows: list[list]
    execution_time_ms: int
    error: str | None = None


class EventColumn(BaseModel):
    name: str
    sql: str
    """How a query reads it: a property can be inside a JSON."""


class EventColumns(BaseModel):
    columns: list[EventColumn]


_SIMPLE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
# Between quotes, these words are names like the others.
_WORDS_OF_SQL = re.compile(
    r"all|and|any|as|asc|between|by|case|cast|check|column|constraint|create|cross|current"
    r"|default|delete|desc|distinct|drop|else|end|exists|false|for|foreign|from|full|group"
    r"|having|in|index|inner|insert|interval|into|is|join|key|left|like|limit|natural|not"
    r"|null|offset|on|or|order|outer|over|partition|primary|range|references|right|rows?"
    r"|select|set|table|then|to|true|union|unique|update|user|using|values|when|where|window"
    r"|with",
    re.IGNORECASE,
)


@router.get("/query-studio/events")
def describe_events(db: EventsDb) -> EventColumns:
    """What a query finds in ``events``, whatever the warehouse calls it."""

    def written(name: str) -> str:
        is_simple = _SIMPLE.fullmatch(name) and not _WORDS_OF_SQL.fullmatch(name)
        return name if is_simple else db.quote(name)

    names, _ = db.execute_with_columns("SELECT * FROM events LIMIT 0")
    known = {name.lower() for name in names}
    properties = db.get_custom_prop_exprs().items()
    return EventColumns(
        columns=[
            *(EventColumn(name=name, sql=written(name)) for name in names),
            *(
                EventColumn(name=name, sql=sql)
                for name, sql in properties
                if name.lower() not in known
            ),
        ]
    )


@router.post("/query-studio/execute")
def execute_query(
    request: QueryStudioRequest,
    db: EventsDb,
) -> QueryStudioResponse:
    """Execute arbitrary SQL against the active connection and return columns + rows."""
    start = time.monotonic()
    try:
        columns, rows = db.execute_with_columns(request.sql.strip())
    except Exception as exc:
        return QueryStudioResponse(
            columns=[],
            rows=[],
            execution_time_ms=0,
            error=str(exc),
        )
    elapsed_ms = int((time.monotonic() - start) * 1000)
    return QueryStudioResponse(
        columns=columns,
        rows=[list(row) for row in rows],
        execution_time_ms=elapsed_ms,
    )

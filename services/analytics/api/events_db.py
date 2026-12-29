"""What a question is about: the events of a connection, of some days, of some people."""

from typing import Annotated

from fastapi import Depends, HTTPException, Query, Request
from fastapi.dependencies.utils import get_flat_params
from fastapi.routing import APIRoute

from services.analytics.services import get_analytics_db
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.threads import keep_only


def _words_of(route: APIRoute) -> set[str]:
    """What this address reads, as the reference says it."""
    others = (route.openapi_extra or {}).get("parameters", [])
    read = {param.alias for param in get_flat_params(route.dependant)}
    return read | {word["name"] for word in others}


def _about(
    request: Request,
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
    people: str | None = Query(
        None,
        description="Only the people at the end of one or more threads, as JSON: "
        '`[{"from": "2026-11-01", "to": "2026-11-30", "filters": {"country": "FR"}, '
        '"thread": [{"did": "signup"}]}]`. `/api/thread` says what a thread can have',
    ),
) -> AnalyticsDatabase:
    # `start` for `start_date` would be an answer about the whole history.
    if unknown := request.query_params.keys() - _words_of(request.scope["route"]):
        raise HTTPException(400, f"This question has no word {min(unknown)!r}")
    if people:
        keep_only(db, people)
    return db


EventsDb = Annotated[AnalyticsDatabase, Depends(_about)]
StartDate = Annotated[
    str | None,
    Query(description="The first day, `2026-12-01`, or moment, `2026-12-01T10:00:00`"),
]
EndDate = Annotated[
    str | None, Query(description="The last day, all of it, or the last moment")
]
Filters = Annotated[
    str | None,
    Query(
        description='The events to keep, as JSON: `{"country": "US"}`, or '
        '`{"country": "US|FR"}` for several values'
    ),
]

# What a text is the name of, for the programs that can offer the others.
EVENT = {"format": "event"}
EVENTS = {"format": "events"}
PROPERTY = {"format": "property"}

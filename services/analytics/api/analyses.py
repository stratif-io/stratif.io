"""The standard analyses: what can be asked, and the answers."""

import json
from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.asked import Asked
from services.analytics.api.events_db import EventsDb
from services.analytics.core.auth import get_current_user
from services.analytics.services import query_cache
from services.analytics.services.validators import interpolate_sql

router = APIRouter(
    prefix="/api", tags=["analyses"], dependencies=[Depends(get_current_user)]
)

UNITS = ("day", "week", "month", "quarter", "year")
EVERY_QUESTION = {
    "connection_id",
    "people",
    "start_date",
    "end_date",
    "filters",
    "unit",
}


@router.get("/analyses")
def get_analyses() -> list[dict]:
    """Every analysis: its question, and the words of it that can change."""
    return [
        {
            "id": id,
            "section": analysis.section,
            "name": analysis.name,
            "icon": analysis.icon,
            "question": analysis.question,
            "words": {name: asdict(word) for name, word in analysis.words.items()},
            "figure": analysis.figure,
            "counts": analysis.counts,
            # What is said of the people behind the numbers of each column.
            "people": {name: people.are for name, people in analysis.people.items()},
        }
        for id, analysis in ANALYSES.items()
    ]


@router.get("/analyses/{id}")
def get_analysis(
    id: str,
    request: Request,
    db: EventsDb,
    start_date: str | None = Query(None, description="First day (YYYY-MM-DD)"),
    end_date: str | None = Query(None, description="Last day (YYYY-MM-DD)"),
    filters: str | None = Query(None, description="JSON dict of conditions"),
    unit: str = Query("day", description="day | week | month | quarter | year"),
) -> dict:
    """The answer to one of them. The words of its question are parameters too."""
    if id not in ANALYSES:
        raise HTTPException(404, f"There is no analysis named {id!r}")
    if unit not in UNITS:
        raise HTTPException(400, "A unit is day, week, month, quarter or year")
    analysis = ANALYSES[id]
    words = analysis.read(
        {
            name: value
            for name, value in request.query_params.items()
            if name not in EVERY_QUESTION
        }
    )
    asked = Asked(db, words, start_date, end_date, json.loads(filters or "{}"), unit)
    query, values = asked.query(analysis.query(asked))
    # A word can change what is said of the same rows, as the day of a clock does.
    asked_for = db.people, query, values
    rows = query_cache.get(db.connection_id, *asked_for)
    if rows is None:
        rows = db.execute(query, values)
        query_cache.set(db.connection_id, rows, *asked_for)
    # Without a row, nothing happened: there is nothing to say about it.
    answer = asdict(analysis.answer(asked, rows)) if rows else {"rows": []}
    return {**answer, "sql": interpolate_sql(query, values)}

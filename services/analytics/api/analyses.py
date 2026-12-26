"""The standard analyses: what can be asked, and the answers."""

import json
from collections.abc import Mapping
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.analysis import Analysis
from services.analytics.analyses.asked import Asked
from services.analytics.core.auth import get_current_user
from services.analytics.services import get_analytics_db
from services.analytics.services.analytics_db import AnalyticsDatabase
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
        }
        for id, analysis in ANALYSES.items()
    ]


@router.get("/analyses/{id}")
def get_analysis(
    id: str,
    request: Request,
    db: Annotated[AnalyticsDatabase, Depends(get_analytics_db)],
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
    words = _words(analysis, request.query_params)
    asked = Asked(db, words, start_date, end_date, json.loads(filters or "{}"), unit)
    query, values = asked.query(analysis.sql(asked))
    rows = db.execute(query, values)
    # Without a row, nothing happened: there is nothing to say about it.
    answer = asdict(analysis.answer(asked, rows)) if rows else {"rows": []}
    return {**answer, "sql": interpolate_sql(query, values)}


def _words(analysis: Analysis, asked: Mapping[str, str]) -> dict[str, str | None]:
    """The words of the question. One that is wrong, or missing, is not kept quiet."""
    for name in asked:
        if name not in {*analysis.words, *EVERY_QUESTION}:
            raise HTTPException(400, f"This question has no word {name!r}")
    for name, word in analysis.words.items():
        can_be_anything = word.kind == "unit" or (word.kind == "event" and word.any)
        if not asked.get(name) and not can_be_anything:
            raise HTTPException(400, f"This question needs its word {name!r}")
    return {name: asked.get(name) or None for name in analysis.words}

"""The standard analyses: what can be asked, and the answers."""

import json
import re
from collections.abc import Callable
from dataclasses import asdict
from typing import Any, Literal, NotRequired, TypedDict

from fastapi import APIRouter, Depends, HTTPException, Request

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.analysis import Analysis
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.words import Choice, Event, Property, Word
from services.analytics.api.described import Sql, described
from services.analytics.api.events_db import (
    EVENT,
    PROPERTY,
    EndDate,
    EventsDb,
    Filters,
    StartDate,
)
from services.analytics.core.auth import get_current_user
from services.analytics.services.validators import interpolate_sql

router = APIRouter(prefix="/api", dependencies=[Depends(get_current_user)])

UNITS = ("day", "week", "month", "quarter", "year")
EVERY_QUESTION = {
    "connection_id",
    "people",
    "start_date",
    "end_date",
    "filters",
    "unit",
}


@described
class AnalysisInShort(TypedDict):
    id: str
    """Its address: `/api/analyses/<id>`."""
    section: Literal["Audience", "Behavior", "Conversion", "Retention"]
    """Its place in the menu."""
    name: str
    """Its name."""
    icon: str
    """The lines of its drawing, of 24 by 24."""
    question: str
    """What it asks. The words that can change are between braces."""
    words: dict[str, dict[str, Any]]
    """These words, and what each one can be."""
    figure: Literal["columns", "layers", "ranks", "clock", "beads"]
    """What draws its answer."""
    counts: str
    """What its numbers count."""
    people: dict[str, str]
    """What is said of the people behind the numbers of a column."""


@described
class Column(TypedDict):
    name: str
    """Its name."""
    kind: Literal["text", "day", "number", "percent", "average"]
    """What its values are. A `percent` goes from 0 to 1."""


@described
class AnalysisAnswer(TypedDict):
    title: NotRequired[str]
    """The answer in one sentence. There is none when nothing happened."""
    detail: NotRequired[str]
    """What else is worth knowing."""
    columns: NotRequired[list[Column]]
    """What each value of a row is."""
    rows: list[list[Any]]
    """In each of them, a value for each column."""
    has_rest: NotRequired[bool]
    """Whether the last row adds up what has no row of its own."""
    sql: Sql


@router.get("/analyses", tags=["Data"], summary="What can be asked")
def get_analyses() -> list[AnalysisInShort]:
    """The questions that have an answer of their own, and the words that they need."""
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
            "people": {name: people.are for name, people in analysis.people.items()},
        }
        for id, analysis in ANALYSES.items()
    ]


def _answer_to(analysis: Analysis) -> Callable:
    def get_analysis(
        request: Request,
        db: EventsDb,
        start_date: StartDate = None,
        end_date: EndDate = None,
        filters: Filters = None,
    ) -> dict:
        # Sent with every question, by the interface.
        unit = request.query_params.get("unit", "day")
        if unit not in UNITS:
            raise HTTPException(400, "A unit is day, week, month, quarter or year")
        words = analysis.read(
            {
                name: value
                for name, value in request.query_params.items()
                if name not in EVERY_QUESTION
            }
        )
        asked = Asked(
            db, words, start_date, end_date, json.loads(filters or "{}"), unit
        )
        query, values = asked.query(analysis.query(asked))
        rows = db.execute(query, values)
        # Without a row, nothing happened: there is nothing to say about it.
        answer = asdict(analysis.answer(asked, rows)) if rows else {"rows": []}
        return {**answer, "sql": interpolate_sql(query, values)}

    return get_analysis


def _parameter(name: str, word: Word) -> dict:
    """What the reference says of a word."""
    match word:
        case Event():
            can_be, schema = "An event, by its name in `/api/events`", EVENT
        case Property():
            can_be, schema = "A property, by its name in `/api/pivot/options`", PROPERTY
        case Choice():
            can_be, schema = "Only this one", {"enum": [*word.options]}
        case _:
            can_be, schema = "The unit", {"enum": [*UNITS], "default": "day"}
    either = getattr(word, "any", None)
    return {
        "name": name,
        "in": "query",
        "required": not (either or "default" in schema),
        "description": f"{can_be}. Without it, {either}" if either else can_be,
        "schema": {"type": "string", **schema},
    }


for id, analysis in ANALYSES.items():
    question = re.sub(r"{(\w+)}", r"`\1`", analysis.question).rstrip(",")
    router.add_api_route(
        f"/analyses/{id}",
        _answer_to(analysis),
        response_model=AnalysisAnswer,
        tags=[analysis.section],
        summary=analysis.name,
        description=f"{question}?",
        operation_id=f"get_{id}",
        openapi_extra={
            "parameters": [
                _parameter(name, word) for name, word in analysis.words.items()
            ]
        },
    )


@router.get("/analyses/{id}", include_in_schema=False)
def get_unknown_analysis(id: str) -> None:
    raise HTTPException(404, f"There is no analysis named {id!r}")

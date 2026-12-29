"""Finds the events of a warehouse, and writes the settings that read them."""

import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

from services.analytics.backends.base import DatabaseBackend
from services.analytics.discovery import by_hand, search
from services.analytics.discovery.ask import Question
from services.analytics.discovery.found import Found, Property
from services.analytics.discovery.preview import Preview, preview, warnings
from services.analytics.services.analytics_db import (
    AnalyticsDatabase,
    source_of_events,
)
from services.analytics.services.categories import infer_category

from .models import CustomProperty, FilterField, SchemaConfigBody
from .warehouse import WarehouseDep, explained

router = APIRouter()


class DiscoverBody(BaseModel):
    model_config = ConfigDict(use_attribute_docstrings=True)

    answers: dict[str, list[str]] = {}
    """What to say to its `questions`, by their id: `{"website": ["…"]}`."""
    query: str = ""
    """A query that gives the events, instead of a search."""


class Discovery(BaseModel):
    model_config = ConfigDict(use_attribute_docstrings=True)

    tool: str | None
    """The tool that made this database, when stratif.io knows it."""
    questions: list[Question]
    """What it cannot know. Each question has a first answer."""
    settings: SchemaConfigBody
    """Where the events are: send it to `PUT /schema`."""
    filters: list[FilterField]
    """What to offer in every question: send it to `PUT /filters`."""
    preview: Preview
    """What it finds with these settings."""
    notes: list[str]
    """What is worth knowing before saving it."""


@router.post("/{conn_id}/discover", summary="Find the events")
def discover_events(warehouse: WarehouseDep, body: DiscoverBody) -> Discovery:
    """Looks for the events in the tables, and writes the setup that reads them.

    Nothing is saved, and nothing is written in the database.
    """
    backend, connection = warehouse.backend, warehouse.connection_id
    # On a connection of its own: the pages do not wait for a long search.
    with explained("The search"), warehouse.connect_alone() as conn:
        tool, questions = None, []
        if body.query.strip():
            found = _by_hand(backend, conn, body.query)
        elif done := search(backend, conn, body.answers):
            tool, questions, found = done.tool, done.questions, done.found
        else:
            raise HTTPException(404, "No events were found")
        source = source_of_events(backend, "", found.query)
        events = backend.build_events_cte(source, *found.core, [])
        db = AnalyticsDatabase(conn, backend, events)
        seen = preview(db, found.since)
        return Discovery(
            tool=tool,
            questions=questions,
            settings=_settings(connection, found, questions),
            filters=_filters(connection, found),
            preview=seen,
            notes=[*found.notes, *warnings(db, seen)],
        )


def _by_hand(backend: DatabaseBackend, conn, query: str) -> Found:
    try:
        return by_hand.read(backend, conn, query)
    except by_hand.WrongColumns as wrong:
        raise HTTPException(400, str(wrong)) from wrong


def _settings(
    connection: str, found: Found, questions: list[Question]
) -> SchemaConfigBody:
    user_id, timestamp, event_name = found.core
    return SchemaConfigBody(
        events_table="",
        events_query=found.query,
        answers={question.id: question.answer for question in questions},
        user_id_field=user_id,
        timestamp_field=timestamp,
        event_name_field=event_name,
        custom_properties=[
            CustomProperty(
                id=_id(connection, one),
                name=one.name,
                path=one.path,
                type=one.type,  # ty: ignore[invalid-argument-type]
                category=infer_category(one.name),
            )
            for one in found.properties
        ],
    )


def _filters(connection: str, found: Found) -> list[FilterField]:
    named = {one.name: one for one in found.properties}
    return [
        FilterField(ref=_id(connection, named[name]), label=_label(name))
        for name in found.filters
        if name in named
    ]


def _id(connection: str, one: Property) -> str:
    """Always the same: the filters and the addresses of the pages name it."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"{connection}/{one.path}"))


def _label(name: str) -> str:
    words = name.replace("_", " ")
    return words[:1].upper() + words[1:]

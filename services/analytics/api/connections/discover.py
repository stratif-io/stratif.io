"""Finds the events of a warehouse, and writes the settings that read them."""

import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.analytics.discovery import Search, search
from services.analytics.discovery.ask import Question
from services.analytics.discovery.found import Found, Property
from services.analytics.discovery.preview import Preview, preview
from services.analytics.services.analytics_db import (
    AnalyticsDatabase,
    source_of_events,
)

from .models import CustomProperty, FilterField, SchemaConfigBody
from .schema_detect import infer_category
from .warehouse import WarehouseDep, explained

router = APIRouter()


class DiscoverBody(BaseModel):
    # {"website": ["…"]}, by the id of a question.
    answers: dict[str, list[str]] = {}


class Discovery(BaseModel):
    tool: str | None
    questions: list[Question]
    # Ready for PUT /schema and PUT /filters.
    settings: SchemaConfigBody
    filters: list[FilterField]
    preview: Preview
    notes: list[str]


@router.post("/{conn_id}/discover")
def discover_events(warehouse: WarehouseDep, body: DiscoverBody) -> Discovery:
    """Nothing is saved, and nothing is written in the warehouse."""
    backend, connection = warehouse.backend, warehouse.connection_id
    with explained("The search"), warehouse.connect() as conn:
        done = search(backend, conn, body.answers)
        if not done:
            raise HTTPException(404, "No events were found")
        found = done.found
        source = source_of_events(backend, found.table, found.query)
        columns = (found.user_id, found.timestamp, found.event_name)
        events = backend.build_events_cte(source, *columns, [])
        return Discovery(
            tool=done.tool,
            questions=done.questions,
            settings=_settings(connection, done),
            filters=_filters(connection, found),
            preview=preview(AnalyticsDatabase(conn, backend, events)),
            notes=found.notes,
        )


def _settings(connection: str, done: Search) -> SchemaConfigBody:
    found = done.found
    return SchemaConfigBody(
        events_query=found.query,
        events_table=found.table,
        answers={question.id: question.answer for question in done.questions},
        user_id_field=found.user_id,
        timestamp_field=found.timestamp,
        event_name_field=found.event_name,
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

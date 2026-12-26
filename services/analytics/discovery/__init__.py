"""Finds the events of a database, without any AI.

A tool that we know (``known/``) gives its setup by itself. For any other database, the
names and the first rows suggest one (``unknown/``). In both cases every question has an
answer from the start: people only change what is wrong.
"""

from dataclasses import dataclass

from services.analytics.backends.base import DatabaseBackend
from services.analytics.discovery import unknown
from services.analytics.discovery.ask import Ask, Option, Question
from services.analytics.discovery.found import Found
from services.analytics.discovery.known import TOOLS
from services.analytics.discovery.tables import by_schema

SOMETHING_ELSE = "other"


@dataclass
class Search:
    # The name of the tool, or nothing when we do not know it.
    tool: str | None
    questions: list[Question]
    found: Found


def search(
    backend: DatabaseBackend, conn, answers: dict[str, list[str]]
) -> Search | None:
    ask = Ask(answers)
    schemas = by_schema(backend, conn)
    known = {
        f"{tool.name} {schema}".strip(): (tool, tables)
        for schema, tables in schemas.items()
        for tool in TOOLS
        if tool.fits(tables)
    }
    if known:
        options = [Option(value=name, label=name) for name in known]
        other = Option(value=SOMETHING_ELSE, label="Something else")
        chosen = ask.one("tool", "What is in this database?", [*options, other])
        if chosen in known:
            tool, tables = known[chosen]
            return Search(tool.name, ask.questions, tool.find(tables, ask))

    if not schemas:
        return None
    schema = next(iter(schemas))
    if len(schemas) > 1:
        options = [
            Option(
                value=name,
                label=name or "The schema in use",
                detail=f"{len(tables)} tables",
            )
            for name, tables in schemas.items()
        ]
        schema = ask.one("schema", "Where are your tables?", options)
    found = unknown.find(schemas[schema], ask)
    return Search(None, ask.questions, found) if found else None

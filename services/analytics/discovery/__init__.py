"""Finds the events of a database, without any AI.

A tool that we know (``known/``) gives its setup by itself. Its questions have an answer
from the start: people only change what is not theirs.
"""

from dataclasses import dataclass

from services.analytics.backends.base import DatabaseBackend
from services.analytics.discovery.ask import Ask, Option, Question
from services.analytics.discovery.found import Found
from services.analytics.discovery.known import TOOLS
from services.analytics.discovery.tables import by_schema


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
    known = {
        f"{tool.name} {schema}".strip(): (tool, tables)
        for schema, tables in by_schema(backend, conn).items()
        for tool in TOOLS
        if tool.fits(tables)
    }
    if not known:
        return None
    options = [Option(value=name, label=name) for name in known]
    tool, tables = known[ask.one("tool", "What is in this database?", options)]
    found = tool.find(tables, ask)
    return Search(tool=tool.name, questions=ask.questions, found=found)

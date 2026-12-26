"""What a search gives: where the events are, and what they say."""

import re
from dataclasses import dataclass, field
from datetime import datetime

CORE = ("user_id", "timestamp", "event_name")


@dataclass(frozen=True)
class Property:
    """Something an event says, such as its country."""

    name: str
    type: str
    # The column that has it, or a key of this column: "traits.plan".
    path: str


@dataclass
class Found:
    """The query that gives the events of a database, and what is in it."""

    query: str
    # Who, when and what: the names of these columns.
    core: tuple[str, str, str] = CORE
    properties: list[Property] = field(default_factory=list)
    # The names of the properties worth a filter. Every question says the first two.
    filters: list[str] = field(default_factory=list)
    # What is worth knowing before reading the numbers.
    notes: list[str] = field(default_factory=list)
    # Where the preview starts, if the whole history costs too much for a look.
    since: datetime | None = None


def column_for(name: str, taken: set[str]) -> str:
    """A name that every engine takes for the column of a query, and that is free."""
    column = re.sub(r"\W+", "_", name, flags=re.ASCII).strip("_").lower()
    if not column or column[0].isdigit():
        column = f"_{column}"
    return _free(column, taken)


def name_for(name: str, taken: set[str], owner: str = "event") -> str:
    """The name of a property, that no other one has: the pages find them by it."""
    return _free(f"{owner}_{name}", taken) if name in taken else name


def _free(name: str, taken: set[str]) -> str:
    free, number = name, 2
    while free in taken:
        free, number = f"{name}_{number}", number + 1
    return free

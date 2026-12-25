"""What a search gives: where the events are, and what they say."""

import re
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Property:
    """Something an event says, such as its country."""

    name: str
    type: str
    # The column that has it, or a key of this column: "traits.plan".
    path: str


@dataclass
class Found:
    """The events of a database. The columns are those of the query, or of the table."""

    query: str = ""
    table: str = ""
    user_id: str = "user_id"
    timestamp: str = "timestamp"
    event_name: str = "event_name"
    properties: list[Property] = field(default_factory=list)
    # The names of the properties worth a filter. Every question says the first two.
    filters: list[str] = field(default_factory=list)
    # What is worth knowing before reading the numbers.
    notes: list[str] = field(default_factory=list)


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

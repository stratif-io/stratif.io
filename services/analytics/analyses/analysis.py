"""What it takes to make an analysis."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Literal

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.words import Word


@dataclass(frozen=True)
class Column:
    name: str
    kind: Literal["text", "day", "number", "percent"] = "number"


@dataclass(frozen=True)
class Answer:
    # In one sentence, then what else is worth knowing.
    title: str
    detail: str
    columns: list[Column]
    rows: Sequence[Sequence]


@dataclass(frozen=True)
class Analysis:
    # In the menu: its section, then its own name.
    section: Literal["Audience", "Behavior", "Conversion", "Retention"]
    name: str
    # Its words are between braces. The period and the conditions come after it.
    question: str
    # Writes the query. ``events`` has user_id, timestamp, event_name and properties.
    sql: Callable[[Asked], str]
    # Reads its rows.
    answer: Callable[[Asked, list[tuple]], Answer]
    # How the rows are drawn. Their first column is a name, the next ones are counts.
    #   columns: a column for each row, in the order of a scale
    #   layers:  a layer for each count, over time. A negative one is under the ground
    #   ranks:   a line for each row, with a bar for its first count. When the second one
    #            is of the same kind, the first is what to compare it with
    figure: Literal["columns", "layers", "ranks"]
    words: dict[str, Word] = field(default_factory=dict)
    # What the figure counts.
    counts: str = "people"
    # The lines of a drawing of 24 by 24, as those of https://lucide.dev.
    icon: str = "M3 3v18h18M8 17v-6M13 17V7M18 17v-3"

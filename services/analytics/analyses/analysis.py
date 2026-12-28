"""What it takes to make an analysis."""

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

from fastapi import HTTPException

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.words import Choice, Unit, Word


@dataclass(frozen=True)
class Column:
    name: str
    # An average has decimals when it is small: it is not a number of people.
    kind: Literal["text", "day", "number", "percent", "average"] = "number"


@dataclass(frozen=True)
class Answer:
    # In one sentence, then what else is worth knowing.
    title: str
    detail: str
    columns: list[Column]
    rows: Sequence[Sequence]
    # The last row adds up what has no row of its own: "12 others".
    has_rest: bool = False


@dataclass(frozen=True)
class People:
    """The people that a column of the answer counts, and what a thread says of them."""

    # It goes after "40 of them" and after "people who". Its words are between braces:
    # those of the question, and ``{row}`` for the first cell of the row. The interface
    # knows how to say them (lib/behind.ts): "did {event}" can be "saw /demo".
    are: str
    # The last SELECT, which gives their ``user_id``, for the first cell of a row. When
    # it cannot be one, a ValueError.
    sql: Callable[[Asked, str | None], str]
    # The words of the question that say who they are, when another one does not matter.
    needs: tuple[str, ...] | None = None


@dataclass(frozen=True)
class Analysis:
    # In the menu: its section, then its own name.
    section: Literal["Audience", "Behavior", "Conversion", "Retention"]
    name: str
    # Its words are between braces. The period and the conditions come after it.
    question: str
    # The first steps of the query, between WITH and its last SELECT: what it knows of
    # each person. ``asked.events`` has user_id, timestamp, event_name and properties.
    steps: Callable[[Asked], str]
    # The last SELECT, which counts them.
    sql: Callable[[Asked], str]
    # Reads its rows.
    answer: Callable[[Asked, list[tuple]], Answer]
    # How the rows are drawn. Their first column is a name, the next ones are counts.
    #   columns: a column for each row, in the order of a scale
    #   layers:  a layer for each count, over time. A negative one is under the ground
    #   ranks:   a line for each row, with a bar for its first count. When the second one
    #            is of the same kind, the first is what to compare it with
    #   clock:   a row for each hour of the day, and a clock for each count: all week
    #            long, then on each option of a word named ``day``
    #   beads:   a pack of people for each row, as if everybody was a hundred. The next
    #            counts are the parts of the first one: each of them has its colour
    figure: Literal["columns", "layers", "ranks", "clock", "beads"]
    words: dict[str, Word] = field(default_factory=dict)
    # Who is behind the numbers of a column, by its name: they open a thread.
    people: dict[str, People] = field(default_factory=dict)
    # What the figure counts.
    counts: str = "people"
    # The lines of a drawing of 24 by 24, as those of https://lucide.dev.
    icon: str = "M3 3v18h18M8 17v-6M13 17V7M18 17v-3"

    def query(self, asked: Asked) -> str:
        """The numbers."""
        return f"WITH {self.steps(asked)} {self.sql(asked)}"

    def read(
        self, words: Mapping[str, str], people: People | None = None
    ) -> dict[str, str | None]:
        """The words of the question. One that is wrong, or missing, is not kept quiet."""
        needed = self.words if not people or people.needs is None else people.needs
        for name in words:
            if name not in self.words:
                raise HTTPException(400, f"This question has no word {name!r}")
        for name, word in self.words.items():
            can_be_anything = isinstance(word, Unit) or getattr(word, "any", None)
            if name in needed and not words.get(name) and not can_be_anything:
                raise HTTPException(400, f"This question needs its word {name!r}")
            is_unknown = (
                isinstance(word, Choice) and words.get(name) not in word.options
            )
            if words.get(name) and is_unknown:
                raise HTTPException(400, f"The word {name!r} cannot be {words[name]!r}")
        return {name: words.get(name) or None for name in self.words}

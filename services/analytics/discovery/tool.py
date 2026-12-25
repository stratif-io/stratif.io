"""What it takes to know a tool."""

from collections.abc import Callable
from dataclasses import dataclass

from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables


@dataclass(frozen=True)
class Tool:
    name: str
    # The tables and the columns that nothing else has together.
    needs: dict[str, set[str]]
    # Writes the setup. It can ask questions, and look at the data to answer them.
    find: Callable[[Tables, Ask], Found]

    def fits(self, tables: Tables) -> bool:
        return all(
            name in tables and columns <= set(tables.table(name, "t"))
            for name, columns in self.needs.items()
        )

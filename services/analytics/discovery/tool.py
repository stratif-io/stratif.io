"""What it takes to know a tool."""

from collections.abc import Callable, Iterator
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
    # Whether people choose what the names of the tables start with: "wp_".
    has_prefix: bool = False

    def fits(self, tables: Tables) -> bool:
        return all(
            name in tables and columns <= set(tables.table(name, "t"))
            for name, columns in self.needs.items()
        )

    def found_in(self, tables: Tables) -> Iterator[tuple[str, Tables]]:
        """Each prefix of its tables, and the tables without it."""
        for prefix in self._prefixes(tables):
            mine = tables.after(prefix)
            if self.fits(mine):
                yield prefix, mine

    def _prefixes(self, tables: Tables) -> list[str]:
        if not self.has_prefix:
            return [""]
        one = next(iter(self.needs))
        found = [name.removesuffix(one) for name in tables if name.endswith(one)]
        # "wp_" comes before "wp_2_", the second site of the same program.
        return sorted(found, key=lambda prefix: (len(prefix), prefix))

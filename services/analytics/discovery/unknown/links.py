"""How the tables of a database lead to one another.

A foreign key says it. Many warehouses keep none: then the names do ("customer_id"), or a
column that two tables share ("badge"), and the first rows confirm it.
"""

from collections import deque
from collections.abc import Container, Iterator
from dataclasses import dataclass

from services.analytics.discovery.tables import Table, Tables, last_name
from services.analytics.discovery.unknown import names

# From the hours to a person: hours, contract, application, worker, user.
FAR = 4
# Of all the columns that two tables share, those that are worth a look.
MANY_SHARED = 200


@dataclass(frozen=True)
class Link:
    """``column`` of one table holds the ``key`` of another."""

    column: str
    table: str
    key: str


class Links:
    def __init__(self, tables: Tables, nouns: dict[str, str]):
        self._tables = tables
        self._nouns = nouns
        self._keys = {name: self._key_of(name) for name in tables}
        self._named = {
            # An exact name is better than a last word.
            **{nouns[name].split()[-1]: name for name in tables if self._keys[name]},
            **{nouns[name]: name for name in tables if self._keys[name]},
        }
        self._shared: dict[str, set[str]] = {}
        self._links: dict[str, list[Link]] = {name: [] for name in tables}
        self._add([(name, link) for name in tables for link in self._declared(name)])
        said = [(name, link) for name in tables for link in self._said_in(name)]
        self._add(self._true(said))

    def _add(self, found: list[tuple[str, Link]]) -> None:
        for name, link in self._to_one_row(found):
            self._links[name].append(link)

    def key(self, table: str) -> str | None:
        """The column that tells the rows of a table apart, by its name."""
        return self._keys[table]

    def columns(self, table: str) -> set[str]:
        """Those that lead to another table."""
        return {link.column for link in self._links[table]} | self._shared.get(
            table, set()
        )

    def paths(self) -> dict[str, dict[str, list[Link]]]:
        """To each table with a key, the shortest way from every one that leads to it."""
        paths = {name: self._paths_to(name) for name, key in self._keys.items() if key}
        shared = [one for name in paths for one in self._shared_with(name, paths[name])]
        likely = sorted(shared, key=self._is_unlikely)[:MANY_SHARED]
        for name, link in self._to_one_row(self._true(likely)):
            if name not in paths[link.table]:
                paths[link.table][name] = [link]
                self._shared.setdefault(name, set()).add(link.column)
        return paths

    def _paths_to(self, target: str) -> dict[str, list[Link]]:
        paths: dict[str, list[Link]] = {target: []}
        waiting = deque([target])
        while waiting:
            near = waiting.popleft()
            if len(paths[near]) == FAR:
                continue
            for table, links in self._links.items():
                if table in paths:
                    continue
                if link := next((one for one in links if one.table == near), None):
                    paths[table] = [link, *paths[near]]
                    waiting.append(table)
        return paths

    def same(self, left: Table, column: str, right: Table, key: str) -> str:
        return " = ".join(self._alike(left, column, right, key))

    def _alike(
        self, left: Table, column: str, right: Table, key: str
    ) -> tuple[str, str]:
        """Two columns that can be compared: as texts when their types differ."""
        are_numbers = left.type_of(column) == right.type_of(key) == "number"
        if are_numbers or left.sql_type_of(column) == right.sql_type_of(key):
            return left[column], right[key]
        text = self._tables.backend.cast_to_text
        return text(left[column]), text(right[key])

    def _key_of(self, name: str) -> str | None:
        table, own = self._tables.table(name, "t"), self._nouns[name]
        last = own.split()[-1]
        for column in table:
            leads_to = names.pointed_at(table.name_of(column))
            # "user_id" is the key of "app_users", unless there are "users" elsewhere.
            is_last = leads_to == last and last not in self._nouns.values()
            if names.is_key(column) or leads_to == own or is_last:
                return column
        return None

    def _declared(self, name: str) -> Iterator[Link]:
        """What the foreign keys say."""
        table = self._tables.table(name, "t")
        for column, (target, key) in table.info.links.items():
            link = Link(column.lower(), last_name(target), key.lower())
            if link.column not in table or link.table not in self._tables:
                continue
            other = self._tables.table(link.table, "o")
            # Another schema can have a table of the same name.
            if other.info.name.lower() == target.lower() and link.key in other:
                yield link

    def _said_in(self, name: str) -> Iterator[Link]:
        """What the names of the columns say: ``customer_id``."""
        table, declared = self._tables.table(name, "t"), self.columns(name)
        for column in table:
            target = self._named.get(names.pointed_at(table.name_of(column)))
            if target and target != name and column not in declared:
                yield Link(column, target, str(self._keys[target]))

    def _shared_with(
        self, target: str, known: Container[str]
    ) -> Iterator[tuple[str, Link]]:
        """The people have a badge, and so does each row of the door."""
        table = self._tables.table(target, "o")
        # What leads to somebody else is not their badge.
        others = set() if self._nouns[target] in names.PEOPLE else self.columns(target)
        for column, sample in self._tables.sample(target).items():
            is_unique = 1 < sample.values == sample.filled
            is_other = names.is_own(column) or names.is_date(table.name_of(column))
            if not is_unique or is_other or column in others:
                continue
            for name in self._tables:
                if name not in known and column in self._tables.table(name, "t"):
                    yield name, Link(column, target, column)

    def _is_unlikely(self, shared: tuple[str, Link]) -> tuple[bool, bool]:
        """Somebody uses the badge more than once, and is a "user" rather than a "door"."""
        name, link = shared
        seen = self._tables.sample(name)[link.column]
        return self._nouns[link.table] not in names.PEOPLE, seen.values == seen.filled

    def _to_one_row(self, found: list[tuple[str, Link]]) -> list[tuple[str, Link]]:
        """Otherwise a row counts once for each row that it leads to."""
        unique = self._tables.unique((link.table, link.key) for _, link in found)
        return [one for one in found if (one[1].table, one[1].key) in unique]

    def _true(self, guesses: list[tuple[str, Link]]) -> list[tuple[str, Link]]:
        """Those where most of the first rows find what they lead to."""
        asked = [question for guess in guesses for question in self._rows_of(*guess)]
        counts = [count for (count,) in self._tables.answers(asked)]
        found = zip(guesses, counts[::2], counts[1::2], strict=True)
        return [guess for guess, some, rows in found if 2 * some > rows]

    def _rows_of(self, name: str, link: Link) -> tuple[str, str]:
        """The first rows that find what they lead to, then all the first rows.

        Snowflake only takes ``IN (SELECT …)`` in a WHERE.
        """
        table = self._tables.table(name, "t")
        other = self._tables.table(link.table, "o")
        value, key = self._alike(table, link.column, other, link.key)
        column = table[link.column]
        known = f"SELECT {column} FROM {table} WHERE {column} IS NOT NULL LIMIT 1000"
        rows = f"COUNT(*) FROM ({known}) AS t"
        return f"{rows} WHERE {value} IN (SELECT {key} FROM {other})", rows

"""How the tables of a database lead to one another.

A foreign key says it. Many warehouses keep none: then the names do ("customer_id"), or a
column that two tables share ("badge"), and the first rows confirm it.
"""

from collections import deque
from dataclasses import dataclass

from services.analytics.discovery.tables import Table, Tables, last_name
from services.analytics.discovery.unknown import names

# From the hours to a person: hours, contract, application, worker, user.
FAR = 4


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
        self._links = {name: self._links_of(name) for name in tables}
        self._shared: dict[str, set[str]] = {}

    def key(self, table: str) -> str | None:
        """The column that tells the rows of a table apart, by its name."""
        return self._keys[table]

    def columns(self, table: str) -> set[str]:
        """Those that lead to another table."""
        return {link.column for link in self._links[table]} | self._shared.get(
            table, set()
        )

    def paths_to(self, target: str) -> dict[str, list[Link]]:
        """The shortest way from every table that leads to this one."""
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
        self._add_shared_columns(target, paths)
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

    def _links_of(self, name: str) -> list[Link]:
        table = self._tables.table(name, "t")
        links = []
        for column, (target, key) in table.info.links.items():
            link = Link(column.lower(), last_name(target), key.lower())
            if link.table in self._tables and self._is_unique(link):
                links.append(link)
        declared = {link.column for link in links}
        for column in table:
            target = self._named.get(names.pointed_at(table.name_of(column)))
            if target and target != name and column not in declared:
                link = Link(column, target, str(self._keys[target]))
                if self._is_true(name, link) and self._is_unique(link):
                    links.append(link)
        return links

    def _is_unique(self, link: Link) -> bool:
        """Otherwise a row counts once for each row that it leads to."""
        return self._tables.is_unique(link.table, link.key)

    def _add_shared_columns(self, target: str, paths: dict[str, list[Link]]) -> None:
        """The people have a badge, and so does each row of the door."""
        table = self._tables.table(target, "o")
        for column, sample in self._tables.sample(target).items():
            is_unique = 1 < sample.values == sample.filled
            is_other = names.is_key(column) or names.is_date(table.name_of(column))
            if is_other or not is_unique:
                continue
            link = Link(column, target, column)
            for name in self._tables:
                if name in paths or column not in self._tables.table(name, "t"):
                    continue
                if self._is_true(name, link) and self._is_unique(link):
                    paths[name] = [link]
                    self._shared.setdefault(name, set()).add(column)

    def _is_true(self, name: str, link: Link) -> bool:
        """Whether most of the first rows find what they lead to."""
        table = self._tables.table(name, "t")
        value, key = self._alike(
            table, link.column, self._tables.table(link.table, "o"), link.key
        )
        found, all_rows = self._tables.rows(
            f"SELECT SUM(CASE WHEN {value} IN "
            f"(SELECT {key} FROM {self._tables.table(link.table, 'o')}) "
            f"THEN 1 ELSE 0 END), COUNT(*) FROM (SELECT * FROM {table} "
            f"WHERE {table[link.column]} IS NOT NULL LIMIT 1000) AS t"
        )[0]
        return 2 * (found or 0) > all_rows

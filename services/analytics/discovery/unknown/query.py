"""The query that gives the events, once we know who the people are and what they do."""

from collections.abc import Iterator
from itertools import groupby

from services.analytics.discovery.found import CORE, Property, column_for, name_for
from services.analytics.discovery.tables import Table
from services.analytics.discovery.unknown import names
from services.analytics.discovery.unknown.actions import Action
from services.analytics.discovery.unknown.base import Base
from services.analytics.discovery.unknown.people import People


class Query:
    """One branch for each date of each table, then what is known of the people."""

    def __init__(self, base: Base, people: People, actions: list[Action]):
        self._base = base
        self._people = people
        self._person = base.table(people.table, "p") if people.table else None
        # The tables that say who the people are, and what the query calls their columns.
        self._sheets: dict[str, dict[str, str]] = {
            name: {} for name in _sheets(base, people)
        }
        self._branches = [
            list(branch)
            for _, branch in groupby(
                actions, lambda one: (one.table, one.when, one.others_than)
            )
        ]
        # Several tables give one type to each column. Alone, a table keeps its own.
        self._is_alone = len(self._branches) == 1
        paths = [people.paths.get(one.table, []) for one in actions]
        keys = {path[-1].key if path else people.column for path in paths}
        # The column of the people that every row leads to, and whether the rows can hold
        # it as it is. As texts, some databases compare each row with everybody.
        self._key = keys.pop() if len(keys) == 1 else people.column
        self._ways = {one.table: self._way(one.table) for one in actions}
        self._is_held = self._person is not None and all(
            here.sql_type_of(column) == self._person.sql_type_of(self._key)
            for here, column, _ in self._ways.values()
        )
        # The same for what they do. A column that two of these have is one column.
        self._of_action: dict[str, str] = {}
        self.properties = list(self._properties(actions))

    def _properties(self, actions: list[Action]) -> Iterator[Property]:
        said = {*CORE}
        for table, columns in self._sheets.items():
            for column, kind in _worth_reading(self._base, table):
                name = name_for(column, said, owner=self._base.nouns[table])
                said.add(name)
                yield Property(name, kind, self._called(column, columns))
        for action in actions:
            if action.table in self._sheets:
                continue
            for column, kind in _worth_reading(self._base, action.table):
                already = column in self._of_action
                if not already and column not in (action.named_by, action.kind):
                    name = name_for(column, said)
                    said.add(name)
                    yield Property(name, kind, self._called(column, self._of_action))
        for table in dict.fromkeys(one.table for one in actions if one.named_by):
            for key in self._base.keys(table):
                holder, _, path = key.path.partition(".")
                if key.name not in said:
                    said.add(key.name)
                    called = self._called(holder.lower(), self._of_action)
                    yield Property(key.name, key.type, f"{called}.{path}")

    def _called(self, column: str, columns: dict[str, str]) -> str:
        if column not in columns:
            others = [*self._sheets.values(), self._of_action]
            taken = {path for paths in others for path in paths.values()}
            columns[column] = column_for(column, {*CORE, "person", *taken})
        return columns[column]

    def write(self, left_out: str = "") -> str:
        union = "\nUNION ALL\n".join(map(self._branch, self._branches))
        lines = union.replace("\n", "\n  ")
        clauses = [f"FROM (\n  {lines}\n) AS a"]
        columns = {
            "user_id": self._read("person"),
            "timestamp": self._read("timestamp"),
            "event_name": self._read("event_name"),
        }
        if self._person:
            known, joins = self._about(self._person)
            columns |= known
            clauses += joins
        columns |= {path: self._read(path) for path in self._of_action.values()}
        if left_out:
            clauses.append(f"WHERE CASE WHEN {left_out} THEN 1 ELSE 0 END = 0")
        return self._base.tables.select(columns, *clauses)

    def _about(self, person: Table) -> tuple[dict[str, str], list[str]]:
        """Who the people are, what is known of them, and the joins that read it."""
        text, quoted = self._base.write.cast_to_text, self._base.tables.quoted
        columns = {"user_id": text(person[self._people.column])}
        key = person[self._key] if self._is_held else text(person[self._key])
        joins = [f"JOIN {person} ON {key} = {self._read('person')}"]
        for number, (name, paths) in enumerate(self._sheets.items(), start=1):
            if name == self._people.table:
                columns |= {path: person[column] for column, path in paths.items()}
            elif paths:
                [link], alias = self._people.paths[name], f"p{number}"
                lines = self._one_each(name, link.column, paths).replace("\n", "\n  ")
                same = f"{alias}.{quoted('person')} = {text(person[link.key])}"
                joins.append(f"LEFT JOIN (\n  {lines}\n) AS {alias} ON {same}")
                columns |= {path: f"{alias}.{quoted(path)}" for path in paths.values()}
        return columns, joins

    def _one_each(self, name: str, who: str, paths: dict[str, str]) -> str:
        """One row for each person, even if the table has more of them later."""
        table, text = self._base.table(name), self._base.write.cast_to_text
        columns = {"person": text(table[who])}
        for column, path in paths.items():
            value = table[column]
            if table.type_of(column) == "number":
                # Otherwise ClickHouse says 0 of the people who have no row.
                known = f"CASE WHEN {value} IS NOT NULL THEN {value} END"
            else:
                known = f"NULLIF({table.text(column)}, '')"
            columns[path] = f"MAX({known})"
        return self._base.tables.select(columns, f"FROM {table}", "GROUP BY 1")

    def _read(self, name: str) -> str:
        return f"a.{self._base.tables.quoted(name)}"

    def _branch(self, actions: list[Action]) -> str:
        """The rows of one date of one table."""
        first, write = actions[0], self._base.write
        table, text = self._base.table(first.table), write.cast_to_text
        here, column, joins = self._ways[first.table]
        label, conditions = self._label(table, actions)
        conditions.append(self._base.happened(first.table, first.when))
        if not self._person:
            conditions.append(f"{table[self._people.column]} IS NOT NULL")
        columns = {
            "person": here[column] if self._is_held else text(here[column]),
            "timestamp": self._base.dates(first.table)[first.when],
            "event_name": label,
        }
        for column, path in self._of_action.items():
            is_said = first.table not in self._sheets and column in table
            value = table[column] if is_said else None
            if not self._is_alone and self._is_nested(column):
                value = write.nested(value if table.is_nested(column) else None)
            elif not self._is_alone:
                value = text(value or "NULL")
            columns[path] = value or "NULL"
        where = f"WHERE {' AND '.join(conditions)}"
        return self._base.tables.select(columns, f"FROM {table}", *joins, where)

    def _is_nested(self, column: str) -> bool:
        """In one of the tables at least."""
        tables = (self._base.table(first.table) for first, *_ in self._branches)
        return any(table.is_nested(column) for table in tables)

    def _label(self, table: Table, actions: list[Action]) -> tuple[str, list[str]]:
        """What the rows are called, and which ones have a name."""
        first, write = actions[0], self._base.write
        if first.named_by:
            name = self._name(first.table, first.named_by)
            # In a union, a name can have other letters than the next one.
            return name if self._is_alone else write.cast_to_text(name), []
        if not first.kind:
            return write.text(first.label), []
        value = write.cast_to_text(table[first.kind])
        if first.others_than:
            known = ", ".join(map(write.text, first.others_than))
            is_other = f"({value} IS NULL OR {value} NOT IN ({known}))"
            return write.text(first.label), [is_other]
        start = write.text(first.label.removesuffix(first.value))
        values = ", ".join(write.text(action.value) for action in actions)
        return write.string_concat(start, value), [f"{value} IN ({values})"]

    def _name(self, table: str, column: str) -> str:
        """The name that a row gives itself, or else what the rows of its table are."""
        name = self._base.table(table)[column]
        if not self._base.count(table, f"{name} IS NULL"):
            return name
        text, noun = self._base.write.cast_to_text(name), self._base.nouns[table]
        return f"COALESCE({text}, {self._base.write.text(noun)})"

    def _way(self, name: str) -> tuple[Table, str, list[str]]:
        """From a row to its person: the column that says who, and the joins to read it."""
        here, joins = self._base.table(name), []
        for step, link in enumerate(self._people.paths.get(name, []), start=2):
            if (link.table, link.key) == (self._people.table, self._key):
                return here, link.column, joins
            there = self._base.table(link.table, f"t{step}")
            same = self._base.links.same(here, link.column, there, link.key)
            joins.append(f"JOIN {there} ON {same}")
            here = there
        return here, self._key, joins


def _sheets(base: Base, people: People) -> Iterator[str]:
    """The table of the people, then those that have one row for each of them."""
    if people.table:
        yield people.table
    for name, path in people.paths.items():
        if (
            len(path) == 1
            and names.describes_people(base.nouns[name])
            and base.tables.is_unique(name, path[0].column)
        ):
            yield name


def _worth_reading(base: Base, name: str) -> Iterator[tuple[str, str]]:
    """The columns with a short list of values, and the amounts, with their type."""
    table, sample = base.table(name), base.tables.sample(name)
    for column in table:
        real, kind, seen = table.name_of(column), table.type_of(column), sample[column]
        if kind == "number" and names.is_amount(real) and seen.values > 1:
            yield column, "number"
        elif (
            kind in ("string", "boolean")
            and seen.is_list
            and base.is_said(name, column)
        ):
            yield column, kind

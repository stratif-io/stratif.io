"""The setup of a tool where people do more than visit pages: a shop, a forum, a CRM.

What they do is a date, in a table that leads to them. One line says it:

    Act("order placed", "orders", who="customer_id", when="placed_at",
        only="{status} <> 'draft'", says={"amount": "{total}"})

``placed_at`` is a column of the table. ``stage_id>stage.is_won`` is a column of another
one: the row of ``stage`` whose key is the ``stage_id`` of this row. In a text of SQL, both
are written between braces.

A database does not always have it all: an older version, a part of the tool that nobody
installed. A line without its table, its person or its date is left out, and so is what it
says without its columns. In ``only``, a column that is not there is NULL.
"""

import re
from collections.abc import Iterable, Mapping, Sequence
from contextlib import suppress
from dataclasses import dataclass, field

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.found import CORE, Found, Property, column_for
from services.analytics.discovery.tables import Table, Tables

_COLUMN = re.compile(r"\{([^{}]+)\}")
# What some tools write for "never" is before: a date full of zeros.
_FIRST_DAY = "'1970-01-02'"
# PostgreSQL takes a column that starts with two NULL for a text.
_NO_NUMBER = "NULLIF(0, 0)"


@dataclass(frozen=True)
class People:
    """The table of those who act, and what it says of them."""

    table: str
    # The column that the lines lead to.
    key: str = "id"
    # Who somebody is in the end: a family can be one customer. A text of SQL.
    name: str = "{id}"
    says: Mapping[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class Act:
    """Something that people do."""

    name: str
    table: str
    who: str
    when: str
    only: str = ""
    # What it says: the name of a property, and a text of SQL. What is known of the person
    # goes before.
    says: Mapping[str, str] = field(default_factory=dict)
    # Who does it when it leads to nobody: "visitor {id}", or the first of several that is
    # there. Without any, it does not count.
    or_else: Sequence[str] = ()


def write_setup(
    tables: Tables,
    ask: Ask,
    people: People,
    acts: Sequence[Act],
    numbers: Iterable[str] = (),
    filters: Iterable[str] = (),
    notes: Iterable[str] = (),
) -> Found:
    """Asks which lines count, and unites them. ``numbers``: what can be added up."""
    branches = {
        act.name: _Branch(tables, act) for act in acts if _is_there(tables, act)
    }
    counts = {name: branch.count() for name, branch in branches.items()}
    options = [
        Option(value=name, label=name, detail=f"{count:,}")
        for name, count in counts.items()
        if count
    ]
    everything = [option.value for option in options] or [*branches]
    chosen = [
        branches[name]
        for name in ask.several("counted", "What counts?", options, everything)
    ]

    said = dict.fromkeys(name for one in chosen for name in one.says)
    person = _Row(tables, people.table, "p")
    name = tables.backend.cast_to_text(person.sql(people.name))
    known = person.says(people.says)
    # What nobody has is not worth a filter.
    known = {
        what: _said(tables, known[what])
        for what in tables.written(known, f"FROM {person}", *person.joins)
    }
    paths: dict[str, str] = {}
    for what in [*said, *known]:
        paths[what] = column_for(what, {*CORE, "person", "stranger", *paths.values()})

    numbers, quoted = {*numbers}, tables.quoted
    has_strangers = any(one.act.or_else for one in chosen)
    union = "\nUNION ALL\n".join(
        one.write({name: paths[name] for name in said}, numbers, has_strangers)
        for one in chosen
    ).replace("\n", "\n  ")
    is_known = f"{person.column(people.key)} = e.{quoted('person')}"
    leads, where = f"JOIN {person} ON {is_known}", ""
    if has_strangers:
        # ClickHouse gives a zero, and no NULL, when the join finds nobody.
        known_name = f"CASE WHEN {is_known} THEN {name} END"
        name = f"COALESCE({known_name}, e.{quoted('stranger')})"
        leads, where = f"LEFT {leads}", f"WHERE {name} IS NOT NULL"
    columns = ("timestamp", "event_name", *(paths[name] for name in said))
    # What the tool knows of the person, or else what this event says.
    known = {
        what: f"COALESCE({sql}, e.{quoted(paths[what])})" if what in said else sql
        for what, sql in known.items()
    }
    return Found(
        query=tables.select(
            {
                "user_id": name,
                **{column: f"e.{quoted(column)}" for column in columns},
                **{paths[what]: sql for what, sql in known.items()},
            },
            f"FROM (\n  {union}\n) AS e",
            leads,
            *person.joins,
            where,
        ),
        properties=[
            Property(name, "number" if name in numbers else "string", path)
            for name, path in paths.items()
        ],
        filters=[name for name in filters if name in paths],
        notes=[*notes],
    )


class _Row:
    """A row of a table, and those that its columns lead to, joined when they are read."""

    def __init__(self, tables: Tables, table: str, alias: str):
        self._tables = tables
        self._alias = alias
        self._table = tables.table(table, alias)
        self._near: dict[str, tuple[Table, str]] = {}

    def __str__(self) -> str:
        return str(self._table)

    @property
    def joins(self) -> list[str]:
        return [join for _, join in self._near.values()]

    def find(self, path: str) -> tuple[Table, str]:
        """The table that has a column, and its name there."""
        column, *steps = path.split(">")
        table, way = self._table, ""
        for step in steps:
            name, _, after = step.partition(".")
            way += f">{column}>{name}"
            if way not in self._near:
                there = self._tables.table(name, f"{self._alias}{len(self._near) + 2}")
                key = there[_key_of(name, there)]
                self._near[way] = (
                    there,
                    f"LEFT JOIN {there} ON {key} = {table[column]}",
                )
            table, column = self._near[way][0], after
        return table, column

    def column(self, path: str) -> str:
        """A KeyError when this database does not have it."""
        table, column = self.find(path)
        return table[column]

    def sql(self, text: str) -> str:
        """A text with its columns. The one that is not there is NULL."""

        def written(found: re.Match[str]) -> str:
            try:
                return self.column(found[1])
            except KeyError:
                return "NULL"

        return _COLUMN.sub(written, text)

    def says(self, texts: Mapping[str, str]) -> dict[str, str]:
        """Those whose columns are all there."""
        found = {}
        for name, text in texts.items():
            with suppress(KeyError):
                found[name] = _COLUMN.sub(lambda column: self.column(column[1]), text)
        return found


def _key_of(name: str, table: Table) -> str:
    """Each tool has its habit: ``id``, ``entity_id``, ``id_address``, ``review_id``."""
    habits = ("id", "entity_id", f"id_{name}", f"{name}_id")
    return next((habit for habit in habits if habit in table), "id")


class _Branch:
    """The rows of one line."""

    def __init__(self, tables: Tables, act: Act):
        self.act = act
        self._tables = tables
        self._row = row = _Row(tables, act.table, "t")
        self._person = row.column(act.who)
        self._when = self._moment(*row.find(act.when))
        self._stranger = ", ".join(map(self._text, act.or_else))
        if len(act.or_else) > 1:
            self._stranger = f"COALESCE({self._stranger})"
        self.says = row.says(act.says)
        tests = [f"{row.column(act.when)} > {_FIRST_DAY}"]
        if not act.or_else:
            tests.append(f"{self._person} IS NOT NULL")
        if act.only:
            tests.append(row.sql(act.only))
        self._clauses = [f"FROM {row}", *row.joins, f"WHERE {' AND '.join(tests)}"]

    def count(self) -> int:
        return self._tables.rows(f"SELECT COUNT(*) {' '.join(self._clauses)}")[0][0]

    def write(
        self, paths: Mapping[str, str], numbers: set[str], has_strangers: bool
    ) -> str:
        """Every line gives the same columns, with the same types."""
        write = self._tables.backend
        columns = {"person": self._person}
        if has_strangers:
            columns["stranger"] = self._stranger or "NULL"
        columns |= {"timestamp": self._when, "event_name": write.text(self.act.name)}
        for name, path in paths.items():
            sql = self.says.get(name)
            if name in numbers:
                columns[path] = sql or _NO_NUMBER
            else:
                columns[path] = _said(self._tables, sql) if sql else "NULL"
        return self._tables.select(columns, *self._clauses)

    def _moment(self, table: Table, column: str) -> str:
        """A day can be beside a moment in the same column, once it is one too."""
        write, is_moment = self._tables.backend, "time" in table.sql_type_of(column)
        if is_moment and not write.dates_are_texts:
            return table[column]
        return write.as_timestamp(table[column])

    def _text(self, words: str) -> str:
        """``visitor {id}``, as SQL writes it. NULL without its column."""
        write = self._tables.backend
        # The words and the columns, one after the other.
        parts = [
            write.cast_to_text(self._row.column(part))
            if number % 2
            else write.text(part)
            for number, part in enumerate(_COLUMN.split(words))
            if part
        ]
        # An empty e-mail address is nobody.
        return write.string_concat(*parts) if parts[1:] else f"NULLIF({parts[0]}, '')"


def _said(tables: Tables, sql: str) -> str:
    """An empty text says nothing."""
    return f"NULLIF({tables.backend.cast_to_text(sql)}, '')"


def _is_there(tables: Tables, act: Act) -> bool:
    try:
        row = _Row(tables, act.table, "t")
        return bool(row.column(act.who) and row.column(act.when))
    except KeyError:
        return False

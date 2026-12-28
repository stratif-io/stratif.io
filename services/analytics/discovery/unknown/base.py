"""The tables of an unknown database, with what their names and their rows say."""

import re
from collections.abc import Iterable
from functools import cache

from services.analytics.analyses.units import LATEST
from services.analytics.discovery.found import Property
from services.analytics.discovery.tables import Table, Tables, last_name
from services.analytics.discovery.unknown import names
from services.analytics.discovery.unknown.links import Links

# What many programs write for "never": the zero of a computer, west of Greenwich too.
NEVER = ("1970-01-01", "1969-12-31", "0001-01-01", "0000-00-00")


class Base:
    def __init__(self, tables: Tables):
        self.tables = tables
        self.write = tables.backend
        real = {name: self._real(name) for name in tables}
        nouns = names.nouns(real.values())
        # What one row of each table is.
        self.nouns = {name: nouns[real[name]] for name in tables}
        self.links = Links(tables, self.nouns)
        self.dates = cache(self._dates)
        self._counts: dict[tuple[str, str, str], int] = {}

    def table(self, name: str, alias: str = "t") -> Table:
        return self.tables.table(name, alias)

    def _real(self, table: str) -> str:
        """Its name with its capitals, and without its schema."""
        return self.table(table).info.name.rpartition(".")[2]

    def count(self, name: str, condition: str = "", alias: str = "t") -> int:
        self.count_together([(name, condition)], alias)
        return self._counts[name, condition, alias]

    def count_together(
        self, asked: Iterable[tuple[str, str]], alias: str = "t"
    ) -> None:
        """What `count` will say of these tables, with one query instead of many."""
        new = [one for one in dict.fromkeys(asked) if (*one, alias) not in self._counts]
        counts = self.tables.answers(
            f"COUNT(*) FROM {self.table(name, alias)}"
            + (f" WHERE {condition}" if condition else "")
            for name, condition in new
        )
        for one, (count,) in zip(new, counts, strict=True):
            self._counts[*one, alias] = count

    def values(
        self, name: str, column: str, limit: int, condition: str = ""
    ) -> list[tuple[str, int]]:
        """The values of a column, the most common first, and their number of rows."""
        table = self.table(name)
        value = table.text(column)
        where = " AND ".join(filter(None, [f"{value} <> ''", condition]))
        return self.tables.rows(
            f"SELECT {value}, COUNT(*) FROM {table} WHERE {where} "
            f"GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT {limit}"
        )

    def happened(self, name: str, when: str) -> str:
        """SQL condition: this date is known."""
        if self.table(name).type_of(when) == "number":
            return f"{self.table(name)[when]} > 0"
        moment, sample = self.dates(name)[when], self.tables.sample(name)[when]
        known = []
        if sample.low.startswith(NEVER):
            known.append(f"{moment} > '1970-01-02 00:00:00'")
        if sample.high > str(LATEST):
            known.append(f"{moment} < '{LATEST} 00:00:00'")
        return " AND ".join(known) or f"{moment} IS NOT NULL"

    def keys(self, table: str) -> list[Property]:
        """What its JSON columns hold: ``properties.plan``."""
        info = self.write.detect_schema(self.tables.conn, self.table(table).info.name)
        if last_name(info.events_table) != table:
            return []
        return [
            Property(key["name"], key["type"], key["path"])
            for key in info.proposed_custom_properties
            if "." in key["path"]
        ]

    def is_said(self, name: str, column: str) -> bool:
        """Whether a column says something of a row: not a link, nor who it is."""
        real = self.table(name).name_of(column)
        is_link = names.pointed_at(real) or column in self.links.columns(name)
        return not (is_link or names.is_personal(real) or column in self.dates(name))

    def _dates(self, name: str) -> dict[str, str]:
        """The columns that say when something happened, as SQL moments."""
        table = self.table(name)
        found = {
            column: moment
            for column in table
            if names.is_date_of_action(table.name_of(column))
            and (moment := self._moment(name, table, column))
        }
        # Its creation comes first, whatever the order of the columns.
        return dict(
            sorted(
                found.items(),
                key=lambda date: not names.is_creation(table.name_of(date[0])),
            )
        )

    def _moment(self, name: str, table: Table, column: str) -> str | None:
        value, kind = table[column], table.sql_type_of(column)
        sample = self.tables.sample(name)[column]
        ends = (sample.low or "", sample.high or "")
        if all(re.match(r"\d{4}-\d\d-\d\d", end) for end in ends):
            is_moment = "time" in kind and not self.write.dates_are_texts
            return value if is_moment else self.write.as_timestamp(value)
        # The seconds since 1970 have 10 digits, the milliseconds 13.
        if names.is_date(table.name_of(column)) and re.fullmatch(r"\d{10,16}", ends[1]):
            parts = {13: "1000.0", 16: "1000000.0"}.get(len(ends[1]))
            return self.write.from_epoch(f"{value} / {parts}" if parts else value)
        return None

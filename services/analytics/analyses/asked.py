"""What somebody asks: the words, the period and the conditions, as pieces of SQL."""

import re
from collections.abc import Iterable, Iterator, Mapping
from copy import copy
from datetime import date

from services.analytics.analyses.units import LONGEST, day_of, next_unit, start_of
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import parse_date

# Where a value goes in the text of a query, until the text is complete.
HOLE = "\ue000{}\ue001"
HOLES = re.compile("\ue000(\\d+)\ue001")
ALWAYS = "1 = 1"
# What tells events apart in every database, even without any property.
EVENT_NAME = "event_name"


class Asked:
    """An analysis writes its query with these pieces, in any order."""

    def __init__(
        self,
        db: AnalyticsDatabase,
        words: Mapping[str, str | None],
        start_date: str | None = None,
        end_date: str | None = None,
        filters: Mapping[str, str | None] | None = None,
        unit: str = "day",
    ):
        self.db = db
        # What is written after FROM.
        self.events = "events"
        self.words = words
        self.unit = unit
        self._period = parse_date(start_date), parse_date(end_date)
        self._filters = filters or {}
        self._values: list = []

    def about(
        self,
        words: Mapping[str, str | None],
        unit: str,
        filters: Mapping[str, str | None],
        events: str,
    ) -> "Asked":
        """Another question, inside the same query: same period, and more conditions."""
        other = copy(self)  # it keeps the values of both
        other.words, other.unit, other.events = words, unit, events
        other._filters = {**self._filters, **filters}
        return other

    def value(self, value: object) -> str:
        """A value of the query. It goes to the warehouse on its own, never as SQL."""
        self._values.append(value)
        return HOLE.format(len(self._values) - 1)

    @property
    def in_period(self) -> str:
        """SQL condition: the event is in the period."""
        return self.between(*self._period)

    def between(
        self, start: str | None, end: str | None, column: str = "timestamp"
    ) -> str:
        """SQL condition: the event is in these days, both included."""
        return self._all(*self.db.between(start, end, column))

    @property
    def until_now(self) -> str:
        """SQL condition: without an end, the period goes until today.

        A later date is no moment: many programs write 9999-12-31 for "never".
        """
        _, end = self._period
        return ALWAYS if end else self.between(None, str(date.today()))

    @property
    def fits(self) -> str:
        """SQL condition: the event has the conditions of the question."""
        return self._all(*self.db.build_filter_clauses(dict(self._filters)))

    def did(self, word: str) -> str:
        """SQL condition: the event is the one of this word."""
        event = self.words[word]
        return f"event_name = {self.value(event)}" if event else ALWAYS

    def property_of(self, word: str) -> str:
        """SQL text of the property of this word, or NULL when the event has none."""
        return self.text_of(self.words[word] or "")

    def text_of(self, name: str) -> str:
        """SQL text of a property, or NULL when the event has none."""
        if name == EVENT_NAME:
            return EVENT_NAME
        return f"NULLIF({self.db.as_text(self.db.get_property_expr(name))}, '')"

    @property
    def unit_of_event(self) -> str:
        """SQL date: the day, or the first day of the week, the month... of the event."""
        return self.db.first_day(self.unit, "timestamp")

    def unit_after(self, day: str) -> str:
        """SQL date: the first day of the next one."""
        later = self.db.add_days(day, str(LONGEST[self.unit]))
        return self.db.first_day(self.unit, later)

    def unit_in_period(self, day: str) -> str:
        """SQL condition: a part of the unit that starts on this day is in the period."""
        first, last = self._ends()
        clauses = []
        if first:
            clauses.append(f"{day} >= {self.value(str(first))}")
        if last:
            clauses.append(f"{day} <= {self.value(str(last))}")
        return " AND ".join(clauses) or ALWAYS

    def units(self, known: Iterable[date]) -> Iterator[date]:
        """Every unit of the period, even those where nothing is known."""
        first, last = self._ends()
        known = sorted(known)
        day = first or (known[0] if known else None)
        last = last or (known[-1] if known else None)
        while day and last and day <= last:
            yield day
            day = next_unit(self.unit, day)

    def known_days(self) -> tuple[date, date] | None:
        """The days of the first event and of the last one, whatever the period."""
        query, values = self.query(f"""
            SELECT COUNT(*), MIN(timestamp), MAX(timestamp)
            FROM events
            WHERE {self.fits}
        """)
        [(events, oldest, newest)] = self.db.execute(query, values)
        return (day_of(oldest), day_of(newest)) if events else None

    def _ends(self) -> tuple[date | None, date | None]:
        """The first days of the first and of the last unit of the period."""
        first, last = (
            start_of(self.unit, date.fromisoformat(day[:10])) if day else None
            for day in self._period
        )
        return first, last

    def query(self, sql: str) -> tuple[str, list]:
        """The text of the query, and its values in the order of their ``?``."""
        numbers = [int(number) for number in HOLES.findall(sql)]
        return HOLES.sub("?", sql), [self._values[number] for number in numbers]

    def _all(self, conditions: Iterable[str], values: Iterable) -> str:
        values = iter(values)
        clauses = [
            re.sub(r"\?", lambda _: self.value(next(values)), condition)
            for condition in conditions
        ]
        return " AND ".join(clauses) or ALWAYS

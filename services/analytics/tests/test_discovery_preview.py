from datetime import datetime

import pytest

from services.analytics.backends.base import TooMuchToRead
from services.analytics.discovery.preview import preview, warnings
from services.analytics.services.analytics_db import AnalyticsDatabase

LAST = datetime(2026, 1, 31, 12)


class Warehouse(AnalyticsDatabase):
    """Everybody arrives together, and reading everything costs too much."""

    def __init__(self, limit: bool):
        self.limit = limit
        self.asked = []

    def execute(self, query, params=None):
        self.asked.append((query, params))
        if query == "SELECT MAX(timestamp) FROM events":
            return [(LAST,)]
        if self.limit and "WHERE timestamp >= ?" not in query:
            raise TooMuchToRead("This would read 90 GB.")
        if "arrival" in query:
            return [(LAST, 90)]
        if "GROUP BY" in query:
            return [("/", 200, 100, LAST, LAST)]
        return [(100,)]


def test_the_whole_history_is_read():
    db = Warehouse(limit=False)
    seen = preview(db)
    assert (seen.events, seen.people) == (200, 100)
    assert not any(params for _, params in db.asked)
    assert "This looks like an import" in " ".join(warnings(db, seen))


def test_only_the_last_month_is_when_the_rest_costs_too_much():
    db = Warehouse(limit=True)
    seen = preview(db)
    assert (seen.events, seen.people) == (200, 100)
    assert db.asked[-1][1] == ["2026-01-01 12:00:00"]
    # Who arrived before cannot be told from who arrived in this month.
    assert warnings(db, seen) == [
        "These numbers start on 2026-01-01: reading everything would cost more. "
        "The pages read the period that you choose."
    ]


def test_a_tool_can_say_where_to_start():
    db = Warehouse(limit=False)
    preview(db, since=datetime(2026, 1, 2))
    assert {tuple(params) for _, params in db.asked} == {("2026-01-02 00:00:00",)}


def test_a_month_can_cost_too_much():
    class Huge(Warehouse):
        def execute(self, query, params=None):
            super().execute("SELECT MAX(timestamp) FROM events")
            raise TooMuchToRead("This would read 90 GB.")

    with pytest.raises(TooMuchToRead, match="90 GB"):
        preview(Huge(limit=True))

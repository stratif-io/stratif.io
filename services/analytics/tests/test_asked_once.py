"""The warehouse finds an answer once, whatever the pages that need it."""

import duckdb
import pytest

from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.services import query_cache
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.api_over import api_over

EVENTS = """
    CREATE TABLE events (user_id VARCHAR, timestamp TIMESTAMP, event_name VARCHAR);
    INSERT INTO events VALUES
        ('ann', '2024-01-15 10:00:00', 'visit'),
        ('ann', '2024-01-15 10:05:00', 'order'),
        ('bob', '2024-01-16 11:00:00', 'visit')
"""


@pytest.fixture
def client():
    conn = duckdb.connect(":memory:")
    conn.execute(EVENTS)
    db = AnalyticsDatabase(conn, DuckDBBackend(), None, connection_id="asked-once")
    query_cache.invalidate("asked-once")
    with api_over(db) as client:
        yield client


@pytest.fixture
def asked(monkeypatch) -> list[str]:
    """The queries that reach the warehouse."""
    queries, execute = [], DuckDBBackend.execute

    def execute_and_say(self, conn, query, params):
        queries.append(query)
        return execute(self, conn, query, params)

    monkeypatch.setattr(DuckDBBackend, "execute", execute_and_say)
    return queries


@pytest.mark.parametrize(
    "page",
    [
        "story",
        "thread",
        "loyalty",
        "retention",
        "pivot?row_dimensions=event_name&measures=count_events",
        "path-funnel?events=visit,order",
        "analyses/habits?event=visit",
        "mission-control/metric?metric=unique_users",
        "mission-control/trend?metric=unique_users",
    ],
)
def test_a_page_that_comes_back_asks_nothing(client, asked, page):
    first = client.get(f"/api/{page}").json()
    assert asked
    asked.clear()
    assert client.get(f"/api/{page}").json() == first
    assert asked == []


def test_how_many_visits_and_how_long_are_one_query(client, asked):
    url = "/api/mission-control/metric?metric="
    assert client.get(f"{url}total_sessions").json()["current"] == 2
    assert client.get(f"{url}avg_session_duration_sec").json()["current"] == 150
    assert client.get(f"{url}avg_events_per_session").json()["current"] == 1.5
    assert len(asked) == 1


def test_another_day_of_the_clock_does_not_ask_the_warehouse_again(client, asked):
    """It can take a minute, or send a bill."""
    week, monday = (
        client.get(f"/api/analyses/hours{day}").json() for day in ("", "?day=Monday")
    )
    assert len(asked) == 1
    assert (monday["rows"], monday["sql"]) == (week["rows"], week["sql"])
    assert monday["title"] != week["title"]


@pytest.mark.parametrize("page", ["raw/events", "users/ann/events"])
def test_who_looks_at_the_last_events_sees_those_that_just_came(client, asked, page):
    client.get(f"/api/{page}")
    first = [*asked]
    asked.clear()
    client.get(f"/api/{page}")
    assert asked == first

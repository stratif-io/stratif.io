"""The most common name of all: a table called ``events``, on every engine."""

import pytest

EVENTS = """
    CREATE TABLE events (user_id VARCHAR, timestamp TIMESTAMP, event_name VARCHAR,
        country VARCHAR) {end};
    INSERT INTO events VALUES
        ('ann', '2024-01-05 09:00:00', 'signup', 'FR'),
        ('ann', '2024-01-05 09:10:00', 'purchase', 'FR'),
        ('bob', '2024-01-06 09:00:00', 'signup', 'US'),
        ('bot', '2024-01-06 09:00:00', 'ping', 'US')
"""


@pytest.fixture(scope="module", params=["", "SELECT * FROM events"])
def connection(api, engine, filled, request) -> str:
    """Read as it is, then through a query that somebody wrote."""
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, EVENTS.format(end=end))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    settings = {
        "events_table": found["events_table"],
        "events_query": request.param,
        "custom_properties": found["proposed_custom_properties"],
        **found["suggestions"],
    }
    saved = api.put(url, json=settings)
    assert saved.status_code == 200, saved.text
    return connection


def test_its_events_are_counted(ask):
    asked = {"row_dimensions": "event_name", "measures": "count_events"}
    counted = ask("pivot", **asked)["data"]
    assert {row["event_name"]: row["count_events"] for row in counted} == {
        "signup": 2,
        "purchase": 1,
        "ping": 1,
    }


def test_its_visits_are_found(ask):
    visits = ask("raw/sessions")["data"]
    assert sorted(visit["event_count"] for visit in visits) == [1, 1, 2]


def test_somebody_can_write_a_query_on_it(run):
    steps = "WITH people AS (SELECT DISTINCT user_id FROM events)"
    assert run(f"{steps} SELECT COUNT(*) FROM people") == [[3]]

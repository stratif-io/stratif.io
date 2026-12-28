"""The names that people give to a table or to a property, on every engine."""

import json

import pytest

from services.analytics.tests.engines.dataset import EventRow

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


def test_the_events_of_a_table_called_events_are_counted(ask):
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


NAMED = {
    "Plan": "Capital",
    "plan": "pro",
    "first-page": "/home",
    "select": "yes",
    "page": {"Title": "Home", "url": "/"},
    "$browser": "Safari",
    # No path leads to this one: it is left out, and the others can be saved.
    "first name": "Ann",
}


@pytest.fixture(scope="module")
def named(connected):
    event = EventRow(
        user_id="ann",
        timestamp="2024-01-05 09:00:00",
        event_name="visit",
        properties=json.dumps(NAMED),
    )
    with connected("test_named", [event]) as connection:
        yield connection


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("Plan", "Capital"),
        ("plan", "pro"),
        ("first-page", "/home"),
        ("select", "yes"),
        ("page.Title", "Home"),
        ("$browser", "Safari"),
    ],
)
def test_a_property_is_read_by_its_exact_name(request, api, engine, named, name, value):
    if (engine, name) == ("bigquery", "$browser"):
        # https://docs.cloud.google.com/bigquery/docs/reference/standard-sql/json_functions#JSONPath_format
        reason = "the emulator takes no $ at the start of a key"
        request.applymarker(pytest.mark.xfail(reason=reason, strict=True))
    asked = {"row_dimensions": name, "measures": "count_events"}
    pivot = api.get("/api/pivot", params={"connection_id": named, **asked}).json()
    assert pivot["data"] == [{name: value, "count_events": 1}]

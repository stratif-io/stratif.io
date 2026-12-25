"""The events can come from a query of the connection, on every engine."""

import json
from collections.abc import Iterator

import pytest

from services.analytics.tests.engines.dataset import EVENTS

QUERY = """
    SELECT user_id AS person, timestamp AS moment, event_name AS deed, properties
    FROM test_queried -- isn't it 100%?
    WHERE event_name NOT LIKE '%up';
"""
KEPT = [event for event in EVENTS if event["event_name"] != "signup"]


@pytest.fixture(scope="module")
def connection(api, engine, connected) -> Iterator[str]:
    stored = str.upper if engine == "snowflake" else str
    with connected("test_queried", EVENTS) as connection:
        url = f"/api/connections/{connection}/schema"
        changes = {
            "events_table": "nowhere",
            "events_query": QUERY,
            "user_id_field": stored("person"),
            "timestamp_field": stored("moment"),
            "event_name_field": stored("deed"),
        }
        saved = api.put(url, json={**api.get(url).json(), **changes})
        assert saved.status_code == 200, saved.text
        yield connection


def test_only_the_events_of_the_query_count(ask):
    question = {"start_date": "2023-01-01", "end_date": "2024-12-31"}
    asked = ask("mission-control/metric", metric="total_events", **question)
    assert asked["current"] == len(KEPT)


def test_the_properties_of_the_query_are_conditions(ask):
    events = ask(
        "pivot", measures="count_events", filters=json.dumps({"city": "Paris"})
    )
    in_paris = [event for event in KEPT if '"Paris"' in event["properties"]]
    assert events["data"] == [{"count_events": len(in_paris)}]


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("events/top", {}),
        ("retention", {"start_date": "2023-01-01"}),
        ("conversion", {}),
        ("path-analysis", {}),
        ("path-funnel", {"events": "page_view,purchase"}),
        ("sessions/summary", {}),
        ("raw/events", {}),
        ("raw/sessions", {}),
        ("users", {}),
        ("users/user_001/events", {}),
        ("mission-control/trend", {"metric": "retention_rate"}),
    ],
)
def test_every_page_reads_the_query(ask, path, params):
    answer = ask(path, **{"start_date": "2024-01-01", **params})
    assert answer["data"] != []
    assert "signup" not in json.dumps(answer["data"])

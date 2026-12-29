"""A database has numbers and days where the others have a text: every page answers."""

import json

import pytest

from services.analytics.main import app

MEMORY = {"clickhouse": "ENGINE = Memory"}
PROPERTIES = ("plan", "born", "price")
VISITS = """
    CREATE TABLE visits (user_id INTEGER, timestamp TIMESTAMP, event_name VARCHAR,
        plan INTEGER, born DATE, price FLOAT) {end};
    INSERT INTO visits VALUES
        (1, '2026-01-05 10:00:00', 'open', 0, '1990-05-01', 1.5),
        (1, '2026-01-05 10:05:00', 'buy', 0, '1990-05-01', 20),
        (1, '2026-01-12 10:00:00', 'open', 0, '1990-05-01', 1.5),
        (2, '2026-01-06 11:00:00', 'open', 3, '1984-02-29', 2.5),
        (2, '2026-01-13 11:00:00', 'buy', 3, '1984-02-29', 30)
"""
# What a question cannot do without.
NEEDED = {
    "by": "plan",
    "end": "buy",
    "event": "open",
    "events": "open,buy",
    "field": "born",
    "measures": "unique_users,sum:price",
    "metric": "unique_users",
    "row_dimensions": "born",
    "start": "open",
    "table": "visits",
    "thread": json.dumps([{"did": "open"}]),
    "user_id": "1",
}


@pytest.fixture(scope="module")
def visits(api, filled, engine) -> str:
    connection = filled(engine, VISITS.format(end=MEMORY.get(engine, "")))
    url = f"/api/connections/{connection}"
    found = api.get(f"{url}/schema/detect").json()
    body = {
        "events_table": found["events_table"],
        "custom_properties": found["proposed_custom_properties"],
        **found["suggestions"],
    }
    assert api.put(f"{url}/schema", json=body).status_code == 200
    filters = [{"ref": name, "label": name} for name in PROPERTIES]
    saved = api.put(f"{url}/filters", json={"filter_fields": filters})
    assert saved.status_code == 200, saved.text
    return connection


def _pages() -> list[tuple[str, dict[str, str]]]:
    """Every address that reads the events, with the words that it needs."""
    return [
        (path, {name: NEEDED[name] for name in NEEDED if name in words})
        for path, ways in app.openapi()["paths"].items()
        if "get" in ways
        and {"connection_id", "conn_id"}
        & (words := {one["name"] for one in ways["get"].get("parameters", [])})
    ]


@pytest.mark.parametrize(
    ("path", "asked"), [pytest.param(*page, id=page[0]) for page in _pages()]
)
def test_every_page_answers(api, visits, path, asked):
    address = path.format(conn_id=visits, user_id="1")
    answer = api.get(address, params={"connection_id": visits, **asked})
    assert answer.status_code == 200, answer.text


@pytest.mark.parametrize("name", PROPERTIES)
@pytest.mark.parametrize(
    ("page", "by", "asked"),
    [
        ("analyses/sources", "by", {"event": "open"}),
        ("path-funnel", "by", {"events": "open,buy"}),
        ("pivot", "row_dimensions", {"measures": "unique_users"}),
        ("pivot", "column_dimensions", {"measures": "unique_users"}),
    ],
)
def test_every_property_makes_groups(api, visits, page, by, asked, name):
    params = {"connection_id": visits, **asked, by: name}
    answer = api.get(f"/api/{page}", params=params)
    assert answer.status_code == 200, answer.text


@pytest.mark.parametrize(
    ("condition", "people"),
    [
        ({"plan": 3}, [2]),
        ({"plan": 0}, [1]),
        ({"plan": "0|3"}, [1, 2]),
        ({"born": "1984-02-29"}, [2]),
        ({"price": 1.5}, [1]),
        ({"user_id": 1}, [1]),
    ],
)
def test_a_condition_is_written_as_its_property(api, visits, condition, people):
    params = {"connection_id": visits, "filters": json.dumps(condition)}
    answer = api.get("/api/users", params=params)
    assert answer.status_code == 200, answer.text
    assert sorted(int(one["user_id"]) for one in answer.json()["data"]) == people


def test_somebody_whose_id_is_a_number(api, visits):
    events = api.get(
        "/api/raw/events", params={"connection_id": visits, "user_id": "2"}
    )
    assert events.status_code == 200, events.text
    assert {event["event_name"] for event in events.json()["data"]} == {"open", "buy"}

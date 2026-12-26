"""One table of events, as the tracking of a product writes it, with JSON properties."""

import json

import pytest


def event(who: str, day: int, name: str, **said: object) -> dict:
    return {
        "user_id": who,
        "timestamp": f"2026-01-{day:02} 09:00:00",
        "event_name": name,
        "properties": json.dumps(said),
    }


EVENTS = [
    event("ann", 5, "signed up", plan="free", seats=1, user_id="ann"),
    event("bob", 6, "signed up", plan="pro", seats=12),
    event("ann", 7, "exported", plan="free", seats=3),
]


@pytest.fixture(scope="module")
def tracking(connected):
    with connected("test_tracking", EVENTS) as connection:
        yield connection


@pytest.fixture
def found(api, tracking) -> dict:
    # The other tables of the engine are those of other tests.
    answers = {"people": ["user_id"], "actions": ["test_tracking.timestamp"]}
    response = api.post(
        f"/api/connections/{tracking}/discover", json={"answers": answers}
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_each_row_has_the_name_that_the_table_gives(found):
    assert found["preview"]["actions"] == [
        {"name": "signed up", "events": 2, "people": 2},
        {"name": "exported", "events": 1, "people": 1},
    ]


def test_the_keys_of_the_json_are_properties(api, tracking, found):
    settings = found["settings"]
    kinds = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert kinds == {"plan": "string", "seats": "number"}
    saved = api.put(f"/api/connections/{tracking}/schema", json=settings)
    assert saved.status_code == 200, saved.text
    asked = {"row_dimensions": "plan", "measures": "sum:seats"}
    rows = api.get("/api/pivot", params={"connection_id": tracking, **asked}).json()
    assert {(row["plan"], row["sum_seats"]) for row in rows["data"]} == {
        ("free", 4),
        ("pro", 12),
    }

"""A program that only has the API: no page helps it when something is missing."""

import pytest

pytestmark = pytest.mark.xdist_group("duckdb")  # one worker, one product database

ORDERS = """
    CREATE TABLE orders (customer_id VARCHAR, created_at TIMESTAMP, product VARCHAR);
    INSERT INTO orders VALUES
        ('ann', '2026-01-05 10:00:00', 'chair'),
        ('ann', '2026-01-06 10:00:00', 'table'),
        ('bob', '2026-01-06 11:00:00', 'chair')
"""
EVENTS = """
    CREATE TABLE events (user_id VARCHAR, timestamp TIMESTAMP, event_name VARCHAR);
    INSERT INTO events VALUES ('ann', '2026-01-05 10:00:00', 'signup')
"""
EVENTS_OF_CODES = """
    CREATE TABLE events (user_id UUID, timestamp TIMESTAMP, event_name VARCHAR);
    INSERT INTO events VALUES (uuid(), '2026-01-05 10:00:00', 'signup')
"""


@pytest.fixture(autouse=True)
def nobody_before(api):
    """The other tests of this worker have connections too."""
    for connection in api.get("/api/connections/").json():
        api.delete(f"/api/connections/{connection['id']}")


@pytest.fixture()
def ask(api):
    def ask(connection=None, page="events/top", **words):
        named = {"connection_id": connection} if connection else {}
        answer = api.get(f"/api/{page}", params={**named, **words})
        return answer.status_code, answer.json()

    return ask


def test_the_only_connection_needs_no_name(ask, filled):
    filled("duckdb", EVENTS)
    status, answer = ask()
    assert (status, answer["data"]) == (200, [{"name": "signup", "count": 1}])


def test_several_connections_have_to_be_told_apart(ask, filled):
    first, second = filled("duckdb", EVENTS), filled("duckdb", ORDERS)
    status, answer = ask()
    assert status == 400
    assert "connection_id" in answer["detail"]
    assert first in answer["detail"] and second in answer["detail"]


def test_without_a_connection_there_is_nobody_to_ask(ask):
    assert ask() == (503, {"detail": "No analytics connection configured."})


def test_events_that_nobody_showed_are_asked_for(ask, filled):
    orders = filled("duckdb", ORDERS)
    status, answer = ask(orders)
    assert status == 409
    assert "does not know where its events are" in answer["detail"]
    assert f"/api/connections/{orders}/discover" in answer["detail"]


def test_events_that_are_found_are_not_asked_for(ask, filled):
    """The table has the names that we expect: the question is what is wrong."""
    events = filled("duckdb", EVENTS_OF_CODES)
    status, answer = ask(events, "users/ann/events")
    assert status == 400
    assert "Your warehouse did not run this query" in answer["detail"]


def test_the_values_of_a_property_that_does_not_exist(ask, filled):
    events = filled("duckdb", EVENTS)
    asked = ask(page=f"connections/{events}/field-options", field="contry")
    assert asked == (400, {"detail": "Unknown property: 'contry'"})


def test_a_program_goes_from_nothing_to_an_answer(api, ask, filled):
    orders = filled("duckdb", ORDERS)
    found = api.post(f"/api/connections/{orders}/discover", json={}).json()
    kept = api.put(f"/api/connections/{orders}/schema", json=found["settings"])
    assert kept.status_code == 200, kept.text
    status, answer = ask(orders)
    assert (status, len(answer["data"])) == (200, 1), answer


def test_a_wrong_setup_keeps_the_words_of_the_warehouse(api, ask, filled):
    orders = filled("duckdb", ORDERS)
    api.put(f"/api/connections/{orders}/schema", json={"events_table": "invoices"})
    status, answer = ask(orders)
    assert status == 400
    assert "Your warehouse did not run this query" in answer["detail"]
    assert "invoices" in answer["detail"]

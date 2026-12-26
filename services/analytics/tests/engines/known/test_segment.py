"""Segment and RudderStack: one table per event, that become one list of events."""

import pytest

from .script import insert

# What every table has. A name is NULL as long as nobody signs in.
EVENT = """id VARCHAR, anonymous_id VARCHAR, user_id VARCHAR NULL, timestamp TIMESTAMP,
    received_at TIMESTAMP, context_ip VARCHAR NULL, context_locale VARCHAR NULL,
    context_campaign_source VARCHAR NULL, context_page_path VARCHAR NULL"""
TABLES = """
    CREATE TABLE tracks ({event}, event VARCHAR, event_text VARCHAR) {end};
    CREATE TABLE signed_up ({event}, event VARCHAR, event_text VARCHAR,
        plan VARCHAR NULL, seats INTEGER NULL, email VARCHAR NULL,
        utm_source VARCHAR NULL, user_role VARCHAR NULL) {end};
    CREATE TABLE order_completed ({event}, event VARCHAR, event_text VARCHAR,
        plan VARCHAR NULL, revenue FLOAT NULL, order_id VARCHAR NULL) {end};
    CREATE TABLE newsletter_joined ({event}, event VARCHAR, event_text VARCHAR) {end};
    CREATE TABLE pages ({event}, path VARCHAR, name VARCHAR NULL) {end};
    CREATE TABLE screens ({event}, name VARCHAR) {end};
    CREATE TABLE identifies (id VARCHAR, anonymous_id VARCHAR, user_id VARCHAR,
        timestamp TIMESTAMP, email VARCHAR NULL, role VARCHAR NULL) {end};
    CREATE TABLE users (id VARCHAR, received_at TIMESTAMP, email VARCHAR NULL,
        role VARCHAR NULL) {end}
"""
# When, and on which device. Then who, once somebody signs in.
PAGES = [
    ("2026-01-05 09:00:00", "phone-1", "/"),
    ("2026-01-05 09:01:00", "phone-1", "/pricing"),
    ("2026-01-07 08:59:00", "phone-2", "/"),
    ("2026-01-08 09:00:00", "library", "/"),
    ("2026-01-09 10:00:00", "laptop-1", "/"),
]
SCREENS = [("2026-01-10 11:00:00", "phone-1", "ann", "Home")]
EVENTS = [
    (
        "2026-01-05 09:02:00",
        "phone-1",
        "ann",
        "Signed Up",
        {"plan": "pro", "seats": 3, "utm_source": "a friend", "user_role": "buyer"},
    ),
    ("2026-01-07 09:00:00", "phone-2", None, "Newsletter Joined", {}),
    ("2026-01-08 09:05:00", "library", "cleo", "Signed Up", {"plan": "free"}),
    (
        "2026-01-09 10:01:00",
        "laptop-1",
        "ann",
        "Order Completed",
        {"plan": "pro", "revenue": 40.5, "order_id": "A-1"},
    ),
]
SIGNED_IN = [
    ("phone-1", "ann"),
    ("laptop-1", "ann"),
    ("library", "cleo"),
    ("library", "dan"),
]
ROLES = {"ann": "admin", "cleo": "reader", "dan": "reader"}


def _event(number: int, when: str, device: str, who: str | None = None) -> dict:
    return {
        "id": f"message-{number}",
        "anonymous_id": device,
        "user_id": who,
        "timestamp": when,
        "received_at": "2026-02-01 00:00:00",
        "context_ip": "192.0.2.1",
        "context_campaign_source": "newsletter" if device == "phone-2" else None,
    }


def script(engine: str) -> str:
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    steps = [TABLES.format(event=EVENT, end=end)]
    for number, (when, device, path) in enumerate(PAGES):
        steps.append(insert("pages", **_event(number, when, device), path=path))
    for number, (when, device, who, name) in enumerate(SCREENS, start=100):
        steps.append(insert("screens", **_event(number, when, device, who), name=name))
    for number, (when, device, who, name, said) in enumerate(EVENTS, start=200):
        table = name.lower().replace(" ", "_")
        event = {**_event(number, when, device, who), "event": table}
        event["event_text"] = name
        steps.append(insert("tracks", **event))
        steps.append(insert(table, **event, **said))
    for number, (device, who) in enumerate(SIGNED_IN):
        steps.append(
            insert("identifies", id=str(number), anonymous_id=device, user_id=who)
        )
    steps += [insert("users", id=who, role=role) for who, role in ROLES.items()]
    return ";".join(steps)


@pytest.fixture(scope="module")
def connection(filled, engine) -> str:
    return filled(engine, script(engine))


@pytest.fixture
def search(api, connection):
    def search(**answers: list[str]) -> dict:
        response = api.post(
            f"/api/connections/{connection}/discover", json={"answers": answers}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return search


@pytest.fixture
def ready(api, connection, search) -> None:
    settings = search()["settings"]
    saved = api.put(f"/api/connections/{connection}/schema", json=settings)
    assert saved.status_code == 200, saved.text


def names(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_it_is_recognised_and_needs_no_answer(search):
    found = search()
    assert found["tool"] == "Segment or RudderStack"
    assert names(found) == {
        "/": 4,
        "Signed Up": 2,
        "/pricing": 1,
        "Home": 1,
        "Newsletter Joined": 1,
        "Order Completed": 1,
    }


def test_what_people_do_before_they_sign_in_is_theirs(ready, run):
    """Ann has two devices. Cleo and Dan share one: nobody knows who opened its page."""
    rows = run("SELECT user_id, COUNT(*) FROM events GROUP BY 1 ORDER BY 1")
    assert dict(rows) == {
        "ann": 6,
        "cleo": 1,
        "library": 1,
        "phone-2": 2,
    }


def test_what_the_events_and_the_people_say_is_a_property(search):
    settings = search()["settings"]
    found = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert found == {
        "utm_source": "string",
        "plan": "string",
        "seats": "number",
        "event_utm_source": "string",
        "event_user_role": "string",
        "revenue": "number",
        "user_role": "string",
    }


def test_what_an_event_says_does_not_hide_what_is_known_of_the_person(ready, ask):
    asked = {"row_dimensions": "user_role,event_user_role", "measures": "count_events"}
    rows = ask("pivot", **asked)["data"]
    roles = {(row["user_role"], row["event_user_role"]) for row in rows}
    assert roles == {
        ("admin", None),
        ("admin", "buyer"),
        ("reader", None),
        (None, None),
    }


def test_two_events_that_say_the_same_thing_have_one_property(ready, ask):
    rows = ask("pivot", row_dimensions="plan", measures="count_events,sum:revenue")
    found = {row["plan"]: row for row in rows["data"]}
    assert found["pro"] == {"plan": "pro", "count_events": 2, "sum_revenue": 40.5}
    assert found["free"]["count_events"] == 1


def test_an_answer_changes_what_is_found(search):
    assert names(search(counted=["pages"], pages=["one"])) == {"page view": 5}


def test_the_pages_of_stratif_read_it(ready, ask):
    funnel = ask("path-funnel", events="/,Signed Up,Order Completed")["data"]
    assert [step["users"] for step in funnel] == [3, 1, 1]


AN_APP = """
    CREATE TABLE tracks ({event}, event VARCHAR, event_text VARCHAR) {end};
    CREATE TABLE screens ({event}) {end}
"""


def test_a_screen_without_a_name_is_a_screen(api, filled, engine):
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    screen = insert("screens", **_event(1, "2026-01-05 09:00:00", "phone-1", "ann"))
    app = filled(engine, f"{AN_APP.format(event=EVENT, end=end)};{screen}")
    found = api.post(f"/api/connections/{app}/discover", json={})
    assert found.status_code == 200, found.text
    assert names(found.json()) == {"screen": 1}

"""A database that nobody described: the search reads its names, and checks its rows."""

import re

import pytest

# No key is declared: ClickHouse has none, and many warehouses do not keep them.
SHOP = """
    CREATE TABLE customers (id INTEGER, first_name VARCHAR, country VARCHAR,
        kind VARCHAR, badge VARCHAR, created_at TIMESTAMP, updated_at TIMESTAMP) {end};
    CREATE TABLE orders (id INTEGER, customer_id INTEGER, status VARCHAR,
        amount INTEGER, created_at TIMESTAMP, paid_at TIMESTAMP NULL,
        delivery_due_at TIMESTAMP NULL) {end};
    CREATE TABLE parcels (id INTEGER, order_id INTEGER, carrier VARCHAR,
        shipped_on DATE) {end};
    CREATE TABLE door_log (badge VARCHAR, way VARCHAR, passed_at TIMESTAMP) {end};
    CREATE TABLE schema_migrations (version VARCHAR, applied_at TIMESTAMP) {end};
    INSERT INTO customers VALUES
        (1, 'Ann', 'FR', 'client', 'A1', '2026-01-05 09:00:00', '2026-03-01 00:00:00'),
        (2, 'Bob', 'US', 'client', 'B2', '2026-01-06 09:00:00', '2026-03-01 00:00:00'),
        (3, 'Cleo', 'FR', 'client', 'C3', '2026-01-07 09:00:00', '2026-03-01 00:00:00'),
        (4, 'Dan', 'US', 'staff', 'D4', '2026-01-01 09:00:00', '2026-03-01 00:00:00');
    INSERT INTO orders VALUES
        (10, 1, 'paid', 40, '2026-01-10 10:00:00', '2026-01-10 10:05:00', NULL),
        (11, 2, 'paid', 12, '2026-01-11 10:00:00', '2026-01-11 10:05:00', NULL),
        (12, 1, 'cancelled', 8, '2026-01-15 10:00:00', NULL, '2026-02-01 00:00:00'),
        (13, 4, 'paid', 1, '2026-01-02 10:00:00', '2026-01-02 10:05:00', NULL);
    INSERT INTO parcels VALUES
        (1, 10, 'Bike', '2026-01-12'), (2, 11, 'Truck', '2026-01-13'),
        (3, 13, 'Bike', '2026-01-13');
    INSERT INTO door_log VALUES
        ('A1', 'in', '2026-01-20 18:00:00'), ('A1', 'out', '2026-01-20 19:00:00'),
        ('C3', 'in', '2026-01-21 18:00:00'), ('C3', 'out', '2026-01-21 19:00:00'),
        ('D4', 'in', '2026-01-21 08:00:00'), ('D4', 'out', '2026-01-21 17:00:00');
    INSERT INTO schema_migrations VALUES ('1', '2026-01-01 00:00:00')
"""


@pytest.fixture(scope="module")
def shop(filled, engine) -> str:
    return filled(engine, SHOP.format(end="ENGINE = Memory" * (engine == "clickhouse")))


@pytest.fixture
def search(api, shop):
    def search(**answers: list[str]) -> dict:
        response = api.post(
            f"/api/connections/{shop}/discover", json={"answers": answers}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return search


def actions(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_each_date_that_leads_to_a_person_is_an_action(search):
    found = search()
    assert found["tool"] is None
    assert actions(found) == {
        "customer created": 3,
        "order created": 3,
        "order paid": 2,
        "parcel shipped": 2,
        "door log in": 2,
        "door log out": 2,
    }
    assert found["preview"]["people"] == 3


def test_three_questions_are_enough(search):
    questions = {question["id"]: question for question in search()["questions"]}
    # Other tests have left their schemas on the same server.
    questions.pop("schema", None)
    assert list(questions) == ["people", "actions", "left_out"]
    assert questions["people"]["answer"] == ["customers"]
    assert questions["left_out"]["answer"] == ["kind=staff"]


def test_people_are_joined_by_their_key(search):
    """As texts, some databases compare each of the actions with everybody."""
    query = re.sub(r"[\"`]", "", search()["settings"]["events_query"]).lower()
    assert re.findall(r"join \S+ as p on (.*)", query) == ["p.id = a.person"]


def test_an_answer_changes_what_is_found(search):
    assert actions(search(actions=["orders.paid_at"], left_out=[])) == {"order paid": 3}
    assert actions(search(actions=["door_log.passed_at=in"])) == {"door log in": 2}


def test_what_is_known_of_a_person_or_of_an_action_is_a_property(search):
    settings = search()["settings"]
    found = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert found == {
        "country": "string",
        "kind": "string",
        "status": "string",
        "amount": "number",
        "carrier": "string",
    }


def test_the_pages_of_stratif_read_it(api, shop, search):
    found = search()
    url = f"/api/connections/{shop}"
    assert api.put(f"{url}/schema", json=found["settings"]).status_code == 200
    asked = {"connection_id": shop, "events": "customer created,order paid,door log in"}
    funnel = api.get("/api/path-funnel", params=asked).json()["data"]
    assert [step["users"] for step in funnel] == [3, 2, 1]
    asked = {
        "connection_id": shop,
        "row_dimensions": "status",
        "measures": "sum:amount",
    }
    rows = api.get("/api/pivot", params=asked).json()["data"]
    assert {"status": "cancelled", "sum_amount": 8} in rows

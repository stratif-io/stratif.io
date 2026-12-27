"""Databases that do not keep to the rules: the search goes on, and gives true numbers."""

import pytest

from services.analytics.discovery import tables

MEMORY = {"clickhouse": "ENGINE = Memory"}
RENTALS = """
    CREATE TABLE users (id INTEGER, contact_mail {json}, demo_until DATE,
        test_score INTEGER, is_robot INTEGER, event_name VARCHAR) {end};
    CREATE TABLE rentals (user_id INTEGER, person VARCHAR, kind VARCHAR NULL,
        created_at TIMESTAMP, returned_at TIMESTAMP) {end};
    INSERT INTO users VALUES
        (1, '{{"home": "ann@shop.com"}}', '2026-01-01', 1, 0, 'fair'),
        (2, '{{"home": "bob@shop.com"}}', '2026-01-02', 7, 0, 'fair'),
        (3, '{{"home": "cleo@shop.com"}}', '2026-01-03', 12, 0, 'race'),
        (4, '{{"home": "bot@shop.com"}}', '2026-01-04', 1, 1, 'race');
    INSERT INTO rentals VALUES
        (1, 'adult', 'bike', '2026-01-10 10:00:00', '2026-01-10 12:00:00'),
        (1, 'adult', 'car', '2026-01-10 11:00:00', '1970-01-01 00:00:00'),
        (2, 'child', 'bike', '2026-01-11 10:00:00', '2026-01-11 12:00:00'),
        (3, 'child', NULL, '2026-01-12 10:00:00', '1970-01-01 00:00:00'),
        (4, 'adult', 'bike', '2026-01-12 11:00:00', '2026-01-12 12:00:00');
    {broken}
"""
# A view that gives an error when it is read.
BROKEN = """
    CREATE TABLE gone (id INTEGER) {end};
    CREATE VIEW broken AS SELECT * FROM gone;
    DROP TABLE gone
"""
BROKEN_BY_ENGINE = {
    "postgresql": "CREATE VIEW broken AS SELECT 1 / 0 AS id",
    "snowflake": "CREATE VIEW broken AS SELECT CAST('one' AS INTEGER) AS id",
}


@pytest.fixture(scope="module")
def rentals(filled, engine) -> str:
    end = MEMORY.get(engine, "")
    json = "JSONB" if engine == "postgresql" else "VARCHAR"
    broken = BROKEN_BY_ENGINE.get(engine, BROKEN).format(end=end)
    return filled(engine, RENTALS.format(end=end, json=json, broken=broken))


@pytest.fixture
def found(api, rentals) -> dict:
    response = api.post(f"/api/connections/{rentals}/discover", json={})
    assert response.status_code == 200, response.text
    return response.json()


def test_a_table_that_cannot_be_read_is_left_out(found):
    notes = [note.lower() for note in found["notes"]]
    assert notes == ["broken cannot be read, and is left out."]


def test_a_row_counts_once_for_each_date_that_it_has(found):
    """One has no kind, and two were never returned: 1970 is the zero of computers."""
    actions = {one["name"]: one["events"] for one in found["preview"]["actions"]}
    assert actions == {
        "rental bike": 2,
        "rental car": 1,
        "rental": 1,
        "rental returned": 2,
    }


def test_only_a_yes_or_a_no_says_who_does_not_count(found):
    questions = {question["id"]: question for question in found["questions"]}
    options = [option["value"] for option in questions["left_out"]["options"]]
    assert options == ["is_robot"]


def test_a_column_can_have_a_name_that_we_use(api, rentals, found):
    url = f"/api/connections/{rentals}/schema"
    assert api.put(url, json=found["settings"]).status_code == 200
    asked = {"row_dimensions": "person,user_event_name", "measures": "unique_users"}
    rows = api.get("/api/pivot", params={"connection_id": rentals, **asked}).json()
    people = {tuple(row.values()) for row in rows["data"]}
    assert people == {("adult", "fair", 1), ("child", "fair", 1), ("child", "race", 1)}


# A warehouse often keeps every version of a customer.
HISTORY = """
    CREATE TABLE customers (id INTEGER, country VARCHAR, created_at TIMESTAMP) {end};
    CREATE TABLE orders (customer_id INTEGER, paid_at TIMESTAMP) {end};
    INSERT INTO customers VALUES
        (1, 'FR', '2026-01-05 09:00:00'), (2, 'US', '2026-01-06 09:00:00'),
        (1, 'US', '2026-01-05 09:00:00');
    INSERT INTO orders VALUES
        (1, '2026-01-10 10:00:00'), (1, '2026-01-11 10:00:00'), (2, '2026-01-12 10:00:00')
"""


@pytest.fixture(scope="module")
def history(filled, engine) -> str:
    return filled(engine, HISTORY.format(end=MEMORY.get(engine, "")))


@pytest.mark.parametrize("first_rows", [10_000, 2])
def test_two_rows_for_one_person_do_not_count_twice(
    api, history, first_rows, monkeypatch
):
    """Whether the first rows show it or not."""
    monkeypatch.setattr(tables, "FIRST_ROWS", first_rows)
    found = api.post(f"/api/connections/{history}/discover", json={}).json()
    assert found["preview"]["actions"] == [
        {"name": "order paid", "events": 3, "people": 2}
    ]


NAMELESS = """
    CREATE TABLE app_events (user_id INTEGER, name VARCHAR NULL, sent_at TIMESTAMP) {end};
    INSERT INTO app_events VALUES
        (1, 'opened', '2026-01-10 10:00:00'), (1, 'closed', '2026-01-10 11:00:00'),
        (2, NULL, '2026-01-11 10:00:00')
"""


def test_an_event_without_a_name_has_the_one_of_its_table(api, filled, engine):
    nameless = filled(engine, NAMELESS.format(end=MEMORY.get(engine, "")))
    found = api.post(f"/api/connections/{nameless}/discover", json={}).json()
    actions = {one["name"]: one["events"] for one in found["preview"]["actions"]}
    assert actions == {"opened": 1, "closed": 1, "app event": 1}


ENDLESS = """
    CREATE TABLE loans (user_id INTEGER, created_at TIMESTAMP, returned_at TIMESTAMP) {end};
    INSERT INTO loans VALUES
        (1, '2026-01-10 10:00:00', '2026-01-10 12:00:00'),
        (2, '2026-01-11 10:00:00', '{never}'), (3, '2026-01-12 10:00:00', '{never}')
"""


def test_what_never_came_back_is_not_an_action(api, filled, engine):
    """Many programs write 9999-12-31 for it. ClickHouse has no such year."""
    never = "2106-02-01 00:00:00" if engine == "clickhouse" else "9999-12-31 00:00:00"
    script = ENDLESS.format(end=MEMORY.get(engine, ""), never=never)
    endless = filled(engine, script)
    found = api.post(f"/api/connections/{endless}/discover", json={}).json()
    actions = {one["name"]: one["events"] for one in found["preview"]["actions"]}
    assert actions == {"loan created": 3, "loan returned": 1}
    assert found["preview"]["last"][:10] == "2026-01-12"

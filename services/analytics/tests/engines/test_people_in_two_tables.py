"""A user who is also a candidate: what the second table says is known of the person."""

import json

import pytest

from services.analytics.discovery.tables import Tables

AGENCY = """
    CREATE TABLE users (id INTEGER, status VARCHAR, created_at TIMESTAMP) {end};
    CREATE TABLE candidates (id INTEGER, user_id INTEGER, city VARCHAR,
        status VARCHAR, hours INTEGER, has {json}) {end};
    CREATE TABLE user_settings (user_id INTEGER, language VARCHAR) {end};
    CREATE TABLE visits (user_id INTEGER, status VARCHAR, visited_at TIMESTAMP) {end};
    INSERT INTO users VALUES
        (1, 'open', '2026-01-05 09:00:00'), (2, 'open', '2026-01-06 09:00:00'),
        (3, 'closed', '2026-01-07 09:00:00'), (4, 'closed', '2026-01-08 09:00:00');
    INSERT INTO candidates SELECT 7, 1, 'Lyon', 'hired', 35, {car};
    INSERT INTO candidates SELECT 8, 2, 'Lyon', 'waiting', 20, {no_car};
    INSERT INTO candidates SELECT 9, 3, 'Paris', 'hired', 35, {car};
    INSERT INTO user_settings VALUES (1, 'en'), (1, 'fr'), (2, 'fr');
    INSERT INTO visits VALUES
        (1, 'read', '2026-01-10 10:00:00'), (1, 'left', '2026-01-11 10:00:00'),
        (2, 'read', '2026-01-10 10:00:00'), (4, 'read', '2026-01-12 10:00:00')
"""
# How an engine keeps a JSON. The others have it in a text.
JSON = {
    "postgresql": ("JSONB", "CAST('{}' AS JSONB)"),
    "snowflake": ("VARIANT", "PARSE_JSON('{}')"),
    "databricks": ("VARIANT", "PARSE_JSON('{}')"),
}


@pytest.fixture(scope="module")
def agency(filled, engine) -> str:
    kind, value = JSON.get(engine, ("VARCHAR", "'{}'"))
    car, no_car = (value.format(json.dumps({"car": has})) for has in (True, False))
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    return filled(engine, AGENCY.format(end=end, json=kind, car=car, no_car=no_car))


@pytest.fixture
def setup(api, agency):
    """Searches, saves what was found, and gives the settings."""

    def setup() -> dict:
        url = f"/api/connections/{agency}"
        settings = api.post(f"{url}/discover", json={}).json()["settings"]
        saved = api.put(f"{url}/schema", json=settings)
        assert saved.status_code == 200, saved.text
        return settings

    return setup


@pytest.fixture
def count(api, agency):
    """The number of events for each value: ``count("city")``."""

    def count(by: str) -> dict:
        asked = {"row_dimensions": by, "measures": "count_events"}
        rows = api.get("/api/pivot", params={"connection_id": agency, **asked}).json()
        return {row[by]: row["count_events"] for row in rows["data"]}

    return count


def test_everything_that_a_candidate_does_has_their_city(setup, count):
    setup()
    assert count("city") == {"Lyon": 5, "Paris": 1, None: 2}
    assert count("hours") == {35: 4, 20: 2, None: 2}


def test_the_same_name_in_three_tables_is_three_properties(setup, count):
    names = [prop["name"] for prop in setup()["custom_properties"]]
    assert names == [
        "status",
        "city",
        "candidate_status",
        "hours",
        "has",
        "event_status",
    ]
    assert count("status") == {"open": 5, "closed": 3}
    assert count("candidate_status") == {"hired": 4, "waiting": 2, None: 2}
    assert count("event_status") == {"read": 3, "left": 1, None: 4}


def test_a_column_with_others_inside_is_a_text(setup, count):
    setup()
    has = {
        said and json.loads(said)["car"]: rows for said, rows in count("has").items()
    }
    assert has == {True: 4, False: 2, None: 2}


def test_a_second_row_that_comes_later_does_not_count_twice(setup, count, monkeypatch):
    """The settings of a user have two rows. The day of the search, they had one."""
    monkeypatch.setattr(Tables, "is_unique", lambda *_: True)
    setup()
    assert count("language") == {"fr": 5, None: 3}

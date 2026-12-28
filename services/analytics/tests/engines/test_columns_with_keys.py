"""Every kind of column where a warehouse keeps the properties of an event."""

from collections.abc import Callable

import pytest

JSON = """{"plan": "pro", "seats": 3, "page": {"url": "/home"}}"""
MAP = "map('plan', 'pro', 'seats', '3')"
STRUCT = "STRUCT<plan: STRING, seats: INT, page: STRUCT<url: STRING>>"
AS_STRUCT = (
    "named_struct('plan', 'pro', 'seats', 3, 'page', named_struct('url', '/home'))"
)

KEPT = [
    ("snowflake", "VARIANT", f"PARSE_JSON('{JSON}')"),
    ("snowflake", "OBJECT", f"PARSE_JSON('{JSON}')::OBJECT"),
    ("snowflake", "VARCHAR", f"'{JSON}'"),
    ("databricks", "VARIANT", f"parse_json('{JSON}')"),
    ("databricks", "STRING", f"'{JSON}'"),
    ("databricks", "MAP<STRING, STRING>", MAP),
    ("databricks", STRUCT, AS_STRUCT),
]


@pytest.fixture(scope="module")
def keep(api, filled) -> Callable[[str, str, str], tuple[str, dict]]:
    """Two events, one with this value: the connection, and the properties found."""

    def keep(engine: str, kind: str, value: str) -> tuple[str, dict]:
        connection = filled(
            engine,
            f"""
            CREATE TABLE test_kept (user_id VARCHAR, timestamp TIMESTAMP,
                event_name VARCHAR, props {kind});
            INSERT INTO test_kept SELECT
                'ann', CAST('2024-01-05 09:00:00' AS TIMESTAMP), 'visit', {value};
            INSERT INTO test_kept SELECT
                'bob', CAST('2024-01-06 09:00:00' AS TIMESTAMP), 'order', NULL
            """,
        )
        url = f"/api/connections/{connection}/schema"
        found = api.get(f"{url}/detect").json()
        properties = found["proposed_custom_properties"]
        settings = {**found["suggestions"], "events_table": found["events_table"]}
        saved = api.put(url, json={**settings, "custom_properties": properties})
        assert saved.status_code == 200, saved.text
        return connection, {prop["name"]: prop["type"] for prop in properties}

    return keep


@pytest.fixture(
    scope="module",
    params=[
        pytest.param(
            (engine, kind, value),
            id=f"{engine}-{kind.partition('<')[0].lower()}",
            marks=pytest.mark.xdist_group(engine),
        )
        for engine, kind, value in KEPT
    ],
)
def kept(keep, request) -> tuple[str, dict]:
    return keep(*request.param)


def test_its_keys_are_properties_and_the_column_is_not(kept):
    _, kinds = kept
    assert kinds in (
        {"plan": "string", "seats": "number", "page.url": "string"},
        {"plan": "string", "seats": "string"},  # in a map of texts
    )


def test_the_search_finds_them_too(api, kept):
    connection, kinds = kept
    response = api.post(f"/api/connections/{connection}/discover", json={})
    assert response.status_code == 200, response.text
    found = response.json()
    said = {prop["name"] for prop in found["settings"]["custom_properties"]}
    assert said == kinds.keys()


def test_a_key_is_read(api, kept):
    connection, kinds = kept
    values = {"plan": "pro", "page.url": "/home"}
    for name in values.keys() & kinds.keys():
        asked = {"row_dimensions": name, "measures": "count_events"}
        pivot = api.get("/api/pivot", params={"connection_id": connection, **asked})
        assert pivot.status_code == 200, pivot.text
        rows = {row[name]: row["count_events"] for row in pivot.json()["data"]}
        assert rows[values[name]] == 1


def test_a_key_that_is_a_number_can_be_added(api, kept):
    connection, _ = kept
    asked = {"row_dimensions": "event_name", "measures": "sum:seats"}
    pivot = api.get("/api/pivot", params={"connection_id": connection, **asked})
    assert pivot.status_code == 200, pivot.text
    seats = {row["event_name"]: row["sum_seats"] for row in pivot.json()["data"]}
    assert seats == {"visit": 3, "order": None}


@pytest.mark.xdist_group("databricks")
@pytest.mark.parametrize("engine", ["databricks"])
def test_a_variant_without_keys_is_read_as_a_text(api, keep, engine):
    """Databricks neither groups nor compares a VARIANT."""
    connection, kinds = keep(engine, "VARIANT", """parse_json('"gold"')""")
    [name] = kinds
    asked = {"row_dimensions": name, "measures": "count_events"}
    pivot = api.get("/api/pivot", params={"connection_id": connection, **asked})
    assert pivot.status_code == 200, pivot.text
    rows = {row[name]: row["count_events"] for row in pivot.json()["data"]}
    assert rows == {"gold": 1, None: 1}

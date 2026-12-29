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


def test_the_sql_page_lists_the_names_that_a_query_knows(ask):
    """Not those that they have in the warehouse."""
    columns = ask("query-studio/events")["columns"]
    listed = {column["name"].lower() for column in columns}
    assert listed >= {"user_id", "timestamp", "event_name", "properties", "city"}
    assert not listed & {"person", "moment", "deed"}


def test_the_setup_knows_every_column_of_the_query(api, connection):
    """With their own names, whether a page uses them or not."""
    url = f"/api/connections/{connection}/schema/columns"
    columns = [name.lower() for name in api.get(url).json()["columns"]]
    assert columns == ["person", "moment", "deed", "properties"]


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("events/top", {"start_date": "2024-01-01"}),
        ("retention", {"start_date": "2023-01-01"}),
        ("conversion", {"start_date": "2024-01-01"}),
        ("path-analysis", {"start_date": "2024-01-01"}),
        ("path-funnel", {"events": "page_view,purchase"}),
        ("sessions/summary", {"start_date": "2024-01-01"}),
        ("raw/events", {"start_date": "2024-01-01"}),
        ("raw/sessions", {"start_date": "2024-01-01"}),
        ("users", {"start_date": "2024-01-01"}),
        ("users/user_001/events", {}),
        ("mission-control/trend", {"metric": "retention_rate"}),
    ],
)
def test_every_page_reads_the_query(ask, path, params):
    answer = ask(path, **params)
    assert answer["data"] != []
    assert "signup" not in json.dumps(answer["data"])


@pytest.fixture
def read(api, connection):
    """What a query gives, before it is saved."""

    def read(query: str):
        return api.post(
            f"/api/connections/{connection}/discover", json={"query": query}
        )

    return read


def test_the_columns_of_a_query_are_read(read, stored_name):
    query = (
        "SELECT user_id, timestamp, event_name, properties, LENGTH(event_name) AS size "
        "FROM test_queried"
    )
    answer = read(query)
    assert answer.status_code == 200, answer.text
    found = answer.json()
    settings = found["settings"]
    assert settings["events_query"] == query
    assert settings["user_id_field"] == stored_name("user_id")
    kinds = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert kinds["size"] == "number"
    assert kinds["city"] == "string"
    assert found["preview"]["events"] == len(EVENTS)


def test_what_only_later_events_say_is_read_too(read):
    """A promo code came after a year: the first events know nothing of it."""
    later = "timestamp >= '2024-01-01' THEN '{\"promo\": \"LEA10\"}'"
    answer = read(
        f"SELECT user_id, timestamp, event_name, CASE WHEN {later} ELSE '{{}}' END "
        "AS extras FROM test_queried ORDER BY timestamp"
    )
    properties = answer.json()["settings"]["custom_properties"]
    assert [prop["path"].lower() for prop in properties] == ["extras.promo"]


def test_two_properties_never_have_the_same_name(read):
    answer = read(
        "SELECT user_id, timestamp, event_name, 'Lyon' AS city, properties "
        "FROM test_queried"
    )
    properties = answer.json()["settings"]["custom_properties"]
    names = [prop["name"] for prop in properties]
    assert [name for name in names if "city" in name] == ["city", "properties_city"]


def test_a_query_that_gives_a_name_twice_can_be_saved_or_says_why(
    api, connection, read
):
    answer = read(
        "SELECT user_id, timestamp, event_name, 1 AS country, 2 AS country "
        "FROM test_queried"
    )
    url = f"/api/connections/{connection}/schema"
    before, settings = api.get(url).json(), answer.json().get("settings")
    is_saved = settings and api.put(url, json=settings).status_code == 200
    api.put(url, json=before)
    assert is_saved or (answer.status_code, "country" in answer.text) == (400, True)


def test_a_query_without_the_three_columns_is_refused(read):
    answer = read("SELECT user_id, timestamp FROM test_queried")
    assert answer.status_code == 400
    assert answer.json()["detail"] == (
        "The query must give user_id, timestamp and event_name. There is no event_name."
    )


@pytest.fixture
def broken(api, connection) -> Iterator[str]:
    """The table of the query has gone."""
    url = f"/api/connections/{connection}/schema"
    before = api.get(url).json()
    api.put(url, json={**before, "events_query": QUERY.replace("test_queried", "gone")})
    yield connection
    api.put(url, json=before)


@pytest.mark.parametrize(
    "path", ["events/top", "retention", "story", "thread", "raw/events", "loyalty"]
)
def test_a_page_says_why_the_warehouse_refused(api, broken, path):
    answer = api.get(f"/api/{path}", params={"connection_id": broken})
    assert answer.status_code == 400
    assert "gone" in answer.json()["detail"].lower()


def test_the_setup_says_why_the_columns_are_not_known(api, broken):
    answer = api.get(f"/api/connections/{broken}/schema/columns")
    assert answer.status_code == 400
    assert "gone" in answer.json()["detail"].lower()


@pytest.fixture
def stored_name(engine):
    return str.upper if engine == "snowflake" else str

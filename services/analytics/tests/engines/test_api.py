"""From an empty form to a working dashboard, on every engine."""

import json
from operator import itemgetter

import pytest

from services.analytics.services.pool import _pool
from services.analytics.tests.engines.dataset import EVENTS, TABLE_NAME

WRONG = {
    "duckdb": {"file_path": "/nowhere/test.duckdb"},
    "sqlite": {"file_path": "/nowhere/test.sqlite"},
    "postgresql": {"password": "wrong"},
    "mysql": {"password": "wrong"},
    "clickhouse": {"password": "wrong"},
    "snowflake": {"user": None},  # the simulator accepts any password
    "databricks": {"token": "wrong"},
    "bigquery": {"dataset": "nowhere"},  # the emulator accepts everybody
}


def test_the_right_credentials_connect(api, db_type, connection):
    response = api.post(f"/api/connections/{connection}/test")
    assert response.json() == {"ok": True, "db_type": db_type}


def test_the_wrong_credentials_do_not(api, db_type, credentials):
    body = {"db_type": db_type, "credentials": {**credentials, **WRONG[db_type]}}
    created = api.post("/api/connections/", json={"name": "wrong", **body}).json()
    response = api.post(f"/api/connections/{created['id']}/test")
    api.delete(f"/api/connections/{created['id']}")
    assert response.status_code == 400


def test_new_credentials_apply_at_once(api, db_type, credentials):
    body = {"name": "edited", "db_type": db_type, "credentials": credentials}
    url = "/api/connections/" + api.post("/api/connections/", json=body).json()["id"]
    before = api.get(f"{url}/tables").status_code
    api.patch(url, json={"credentials": WRONG[db_type]})
    after = api.get(f"{url}/tables").status_code
    api.delete(url)
    assert (before, after) == (200, 400)


def test_a_deleted_connection_is_closed(api, db_type, credentials):
    body = {"name": "deleted", "db_type": db_type, "credentials": credentials}
    connection = api.post("/api/connections/", json=body).json()["id"]
    api.get(f"/api/connections/{connection}/tables")
    api.delete(f"/api/connections/{connection}")
    assert connection not in {key[0] for key in _pool}


def test_the_schema_is_detected(api, connection):
    response = api.get(f"/api/connections/{connection}/schema/detect")
    detected = json.loads(response.text.lower())  # Snowflake answers in capitals
    # Databricks says its catalog and its schema too.
    assert detected["events_table"].rpartition(".")[2] == TABLE_NAME
    assert detected["suggestions"] == {
        "user_id_field": "user_id",
        "timestamp_field": "timestamp",
        "event_name_field": "event_name",
    }
    assert {"country", "city", "device_type"} <= {
        found["name"] for found in detected["proposed_custom_properties"]
    }


def test_the_catalogue_lists_tables_and_columns(api, connection):
    tables = api.get(f"/api/connections/{connection}/tables").json()["tables"]
    table = next(t["full_name"] for t in tables if t["name"].lower() == TABLE_NAME)
    response = api.get(
        f"/api/connections/{connection}/columns", params={"table": table}
    )
    columns = {column.lower() for column in response.json()["columns"]}
    assert columns == {"user_id", "timestamp", "event_name", "properties"}


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("events/top", {}),
        ("retention", {}),
        ("conversion", {}),
        ("path-analysis", {}),
        ("pivot", {"measures": "unique_users"}),
        ("sessions/summary", {}),
        ("raw/events", {}),
        ("raw/sessions", {}),
        ("users", {}),
    ],
)
def test_all_time_returns_data(api, connection, path, params):
    response = api.get(f"/api/{path}", params={"connection_id": connection, **params})
    assert response.status_code == 200, response.text
    assert response.json()["data"] != []


@pytest.mark.parametrize(
    ("params", "total", "page"),
    [
        ({"search": "USER_00", "limit": 2}, 9, ["user_001", "user_002"]),
        ({"search": "USER_00", "limit": 2, "offset": 8}, 9, ["user_009"]),
        ({"search": "USER_00", "limit": 2, "offset": 10}, 9, []),
        ({"search": "u_er"}, 0, []),
    ],
)
def test_people_are_searched_and_counted(ask, params, total, page):
    people = ask("users", **params)
    assert people["total"] == total
    assert [person["user_id"] for person in people["data"]] == page


@pytest.mark.parametrize(
    ("field", "order"),
    [("event_name", "asc"), ("user_id", "desc"), ("timestamp", "asc")],
)
def test_the_pages_of_the_events_follow_each_other(ask, field, order):
    """Every event once: by this field, then the newest, the person and the name."""
    question = {"sort_field": field, "sort_order": order, "limit": 1000}
    pages = [ask("raw/events", **question, offset=n)["data"] for n in (0, 1000, 2000)]
    expected = sorted(EVENTS, key=itemgetter("user_id", "event_name"))
    expected.sort(key=itemgetter("timestamp"), reverse=True)
    expected.sort(key=itemgetter(field), reverse=order == "desc")
    assert [
        (
            event["timestamp"][:19].replace("T", " "),
            event["user_id"],
            event["event_name"],
        )
        for page in pages
        for event in page
    ] == [
        (event["timestamp"], event["user_id"], event["event_name"])
        for event in expected
    ]


def test_a_limit_keeps_the_highest_rows_of_a_pivot(ask):
    question = {"row_dimensions": "event_name", "measures": "count_events"}
    pivot = ask("pivot", **question, limit=1)
    assert pivot["data"] == [{"event_name": "page_view", "count_events": 720}]
    assert pivot["sql"].split()[-2:] == ["LIMIT", "1"]


def test_rows_of_equal_measure_come_in_the_order_of_their_names(ask):
    question = {"row_dimensions": "country,event_name", "measures": "unique_users"}
    assert ask("pivot", **question, limit=3)["data"] == [
        {"country": "US", "event_name": "page_view", "unique_users": 4},
        {"country": "FR", "event_name": "page_view", "unique_users": 3},
        {"country": "FR", "event_name": "signup", "unique_users": 3},
    ]


@pytest.mark.parametrize(
    ("day", "number"),
    [("2023-01-01", 0), ("2023-04-01", 6)],
    ids=["sunday", "saturday"],
)
def test_the_days_of_the_week_count_from_sunday(ask, day, number):
    period = {"start_date": day, "end_date": day}
    question = {"row_dimensions": "day_of_week", "measures": "count_events"}
    assert ask("pivot", **question, **period)["data"] == [
        {"day_of_week": number, "count_events": 34}
    ]


def test_the_catalogue_leaves_out_what_belongs_to_the_engine(api, connection):
    places = api.get(f"/api/connections/{connection}/browse").json()["items"]
    names = {place["name"].lower() for place in places}
    assert not names & {"information_schema", "pg_catalog", "pg_toast", "system"}

"""From an empty form to a working dashboard, on every engine."""

import json

import pytest

from services.analytics.tests.engines.dataset import TABLE_NAME

WRONG = {
    "duckdb": {"file_path": "/nowhere/test.duckdb"},
    "sqlite": {"file_path": "/nowhere/test.sqlite"},
    "postgresql": {"password": "wrong"},
    "clickhouse": {"password": "wrong"},
    "snowflake": {"user": None},  # the simulator accepts any password
    "databricks": {"token": "wrong"},
}


def test_the_right_credentials_connect(api, connection):
    response = api.post(f"/api/connections/{connection}/test")
    assert response.json()["ok"] is True


def test_the_wrong_credentials_do_not(api, engine, credentials):
    body = {"db_type": engine, "credentials": {**credentials, **WRONG[engine]}}
    created = api.post("/api/connections/", json={"name": "wrong", **body}).json()
    response = api.post(f"/api/connections/{created['id']}/test")
    api.delete(f"/api/connections/{created['id']}")
    assert response.status_code == 400


def test_the_schema_is_detected(api, connection):
    response = api.get(f"/api/connections/{connection}/schema/detect")
    detected = json.loads(response.text.lower())  # Snowflake answers in capitals
    assert detected["events_table"] == TABLE_NAME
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
        ("paths", {"target_event": "purchase"}),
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

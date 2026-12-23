"""Integration tests for /api/events, /api/events/top, /api/raw/events endpoints."""

import duckdb
import pytest

from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.services.connection_executor import (
    AnalyticsDatabase,
)
from services.analytics.tests.api_over import api_over


def _make_flat_columns_db() -> AnalyticsDatabase:
    """DB whose events table stores properties as flat columns, not a JSON blob.

    Simulates a connection where device_type and country are top-level columns
    (no 'properties' JSON column) and are configured as custom properties.
    """
    conn = duckdb.connect(":memory:")
    conn.execute("""
        CREATE TABLE events (
            user_id VARCHAR,
            timestamp TIMESTAMP,
            event_name VARCHAR,
            device_type VARCHAR,
            country VARCHAR
        )
    """)
    conn.execute("""
        INSERT INTO events VALUES
            ('u1', '2024-01-15 10:00:00', 'Home', 'Mobile', 'US'),
            ('u1', '2024-01-15 10:05:00', 'Purchase', 'Mobile', 'US')
    """)
    return AnalyticsDatabase(
        conn=conn,
        backend=DuckDBBackend(),
        events_cte=None,
        custom_props=[
            {"name": "device_type", "path": "device_type"},
            {"name": "country", "path": "country"},
        ],
        custom_prop_exprs={
            "device_type": '"device_type"',
            "country": '"country"',
        },
        available_columns=frozenset(
            ["user_id", "timestamp", "event_name", "device_type", "country"]
        ),
    )


@pytest.fixture()
def flat_client():
    with api_over(_make_flat_columns_db()) as client:
        yield client


class TestRawEventsCustomProperties:
    def test_custom_props_appear_in_properties_dict(self, flat_client):
        """When the connection has flat-column custom properties, they must be
        returned inside the 'properties' dict — not left empty."""
        response = flat_client.get("/api/raw/events")
        assert response.status_code == 200
        row = response.json()["data"][0]
        assert row["properties"].get("device_type") == "Mobile"
        assert row["properties"].get("country") == "US"

    def test_user_events_custom_props_appear_in_properties_dict(self, flat_client):
        """Same check for the /users/{id}/events endpoint."""
        response = flat_client.get("/api/users/u1/events")
        assert response.status_code == 200
        row = response.json()["data"][0]
        assert row["properties"].get("device_type") == "Mobile"
        assert row["properties"].get("country") == "US"

    @pytest.mark.parametrize("page", ["raw/events", "users/user-E/events"])
    def test_a_column_that_is_only_a_filter(self, filterable_client, page):
        """It is none of the properties of the connection."""
        events = filterable_client.get(f"/api/{page}").json()["data"]
        assert events[0]["properties"] == {"country": "US"}

    def test_the_column_of_the_properties_is_not_one_of_them(self):
        """Even when the connection says that it is a property, and a filter."""
        conn = duckdb.connect(":memory:")
        conn.execute("""
            CREATE TABLE events AS
            SELECT
                'ann' AS user_id,
                TIMESTAMP '2024-01-15 10:00:00' AS timestamp,
                'Home' AS event_name,
                '{"plan": "free"}' AS properties
        """)
        column = {"properties": '"properties"'}
        db = AnalyticsDatabase(
            conn,
            DuckDBBackend(),
            events_cte=None,
            custom_prop_exprs=column,
            filter_exprs=column,
        )
        with api_over(db) as client:
            events = client.get("/api/raw/events").json()["data"]
        assert [event["properties"] for event in events] == [{"plan": "free"}]


@pytest.mark.parametrize(
    ("asked", "order"),
    [
        ({}, "timestamp DESC, user_id, event_name"),
        ({"sort_order": "asc"}, "timestamp ASC, user_id, event_name"),
        ({"sort_field": "user_id"}, "user_id DESC, timestamp DESC, event_name"),
        (
            {"sort_field": "event_name", "sort_order": "asc"},
            "event_name ASC, timestamp DESC, user_id",
        ),
        # The events have three fields to be sorted by.
        ({"sort_field": "price"}, "timestamp DESC, user_id, event_name"),
    ],
)
def test_the_order_of_the_events(client, asked, order):
    """Each field is there once: people read this SQL."""
    sql = client.get("/api/raw/events", params=asked).json()["sql"][1]
    assert f"ORDER BY {order}\n" in sql


class TestEventsEndpoint:
    def test_top_events_returns_200(self, client):
        response = client.get(
            "/api/events/top",
            params={
                "start_date": "2024-01-01",
                "end_date": "2024-01-31",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert "data" in body
        assert isinstance(body["data"], list)

    def test_raw_events_returns_200(self, client):
        response = client.get(
            "/api/raw/events",
            params={
                "start_date": "2024-01-01",
                "end_date": "2024-01-31",
            },
        )
        assert response.status_code == 200

    def test_invalid_date_returns_400(self, client):
        response = client.get(
            "/api/events/top",
            params={
                "start_date": "2024/01/01",
                "end_date": "2024-01-31",
            },
        )
        assert response.status_code == 400

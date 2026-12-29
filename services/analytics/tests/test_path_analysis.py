"""Unit tests for path analysis."""

import json

import duckdb
import pytest

from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.tests.api_over import api_over


@pytest.fixture
def orders():
    """Three people who order for 5, 10 and 20, after the same two steps."""
    conn = duckdb.connect(":memory:")
    conn.execute("""
        CREATE TABLE events AS
        SELECT
            'user_' || price AS user_id,
            TIMESTAMP '2024-01-01 10:00:00' + INTERVAL (step) MINUTE AS timestamp,
            ['view', 'cart', 'order'][step] AS event_name,
            CASE WHEN step = 3 THEN price END AS price,
            price = 5 AS is_first,
        FROM (VALUES (5), (10), (20)) prices(price), range(1, 4) steps(step)
    """)
    exprs = {"price": "price", "is_first": "is_first"}
    db = AnalyticsDatabase(
        conn=conn, backend=DuckDBBackend(), events_cte=None, custom_prop_exprs=exprs
    )
    with api_over(db) as client:
        yield client


@pytest.mark.parametrize(
    ("properties", "times"),
    [
        ({"price_gt": 10}, 1),
        ({"price_gte": 10}, 2),
        ({"price_lt": "10"}, 1),
        ({"price_lte": 10, "price_gt": 5}, 1),
        ({"price": 10}, 1),
        ({"price_in": [5, 20]}, 2),
        ({"is_first": False}, 2),
        ({}, 3),
    ],
)
def test_a_property_is_compared_with_a_value(orders, properties, times):
    kept = json.dumps({"view": {}, "cart": {}, "order": properties})
    question = {"start_event": "view", "end_event": "order", "event_filters": kept}
    paths = orders.get("/api/path-analysis", params=question).json()["data"]
    assert [path["occurrence_count"] for path in paths] == [times]


@pytest.mark.parametrize(
    "question",
    [
        {"min_path_length": 4, "max_path_length": 3},
        {"group_by": "country"},
        {"time_unit": "weeks"},
        {"event_filters": "{"},
    ],
)
def test_a_question_without_an_answer(orders, question):
    answer = orders.get("/api/path-analysis", params=question)
    assert (answer.status_code, [*answer.json()]) == (400, ["detail"])


def test_paths_are_counted_as_they_are_read():
    """The public demo has 1 GB for millions of events: here, less for fewer."""
    conn = duckdb.connect(":memory:")
    conn.execute("""
        CREATE TABLE events AS
        SELECT
            'user_' || (n // 200) AS user_id,
            TIMESTAMP '2024-01-01' + INTERVAL (n % 200) HOUR AS timestamp,
            ['view', 'cart', 'order', 'comment'][1 + (n * 7919 % 104729) % 4] AS event_name
        FROM range(200_000) numbers(n)
    """)
    conn.execute("SET threads = 1; SET temp_directory = ''; SET memory_limit = '130MB'")
    db = AnalyticsDatabase(
        conn=conn, backend=DuckDBBackend(), events_cte=None, custom_prop_exprs={}
    )
    with api_over(db) as client:
        assert len(client.get("/api/path-analysis").json()["data"]) == 10

"""Somebody who did not sign in has no id: the day counts the event, and nobody."""

import pytest

EVENTS = """
    CREATE TABLE test_signed_out (
        user_id VARCHAR NULL, timestamp TIMESTAMP, event_name VARCHAR
    ) {end};
    INSERT INTO test_signed_out VALUES
        (NULL, '2024-03-04 10:00:00', 'visit'),
        (NULL, '2024-03-05 10:00:00', 'visit'),
        ('ann', '2024-03-05 10:00:00', 'visit')
"""


@pytest.fixture
def connection(api, filled, engine) -> str:
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, EVENTS.format(end=end))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    settings = {**found["suggestions"], "events_table": found["events_table"]}
    assert api.put(url, json=settings).status_code == 200
    return connection


@pytest.mark.parametrize(
    ("metric", "line"),
    [
        ("total_events", [1, 2]),
        ("unique_users", [0, 1]),
        ("wau", [0, 1]),
        ("dau_mau_ratio", [0, 1]),
    ],
)
def test_a_day_without_a_person(ask, metric, line):
    period = {"start_date": "2024-03-04", "end_date": "2024-03-05"}
    points = ask("mission-control/trend", metric=metric, **period)["data"]
    assert [point["value"] for point in points] == line

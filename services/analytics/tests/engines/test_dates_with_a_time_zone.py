"""An event at two in the morning in Greenwich, where it is still the day before in
California: it is counted on its day in UTC, whatever the settings of the account."""

import pytest

EVENTS = """
    CREATE TABLE test_night (user_id VARCHAR, timestamp {kind}, event_name VARCHAR);
    INSERT INTO test_night
        SELECT 'ann', CAST('2024-01-08 02:00:00+00:00' AS {kind}), 'visit'
"""


@pytest.fixture(
    params=[
        pytest.param((engine, kind), marks=pytest.mark.xdist_group(engine), id=name)
        for engine, kind, name in (
            ("snowflake", "TIMESTAMP_LTZ", "snowflake-ltz"),
            ("snowflake", "TIMESTAMP_TZ", "snowflake-tz"),
            ("databricks", "TIMESTAMP", "databricks"),
            ("databricks", "TIMESTAMP_NTZ", "databricks-ntz"),
        )
    ]
)
def connection(api, filled, request) -> str:
    engine, kind = request.param
    connection = filled(engine, EVENTS.format(kind=kind))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    settings = {**found["suggestions"], "events_table": found["events_table"]}
    assert api.put(url, json=settings).status_code == 200
    return connection


@pytest.mark.parametrize("unit", ["day", "week"])
def test_it_is_on_its_day_and_in_its_week(ask, unit):
    """That Monday starts a week too."""
    asked = {"metric": "total_events", "granularity": unit}
    period = {"start_date": "2024-01-08", "end_date": "2024-01-08"}
    found = ask("mission-control/trend", **asked, **period)["data"]
    assert [(row["date"][:10], row["value"]) for row in found] == [("2024-01-08", 1)]


def test_it_is_at_its_hour(ask):
    counted = ask("pivot", row_dimensions="hour", measures="count_events")["data"]
    assert [(int(row["hour"]), row["count_events"]) for row in counted] == [(2, 1)]


def test_it_is_listed_at_its_moment(ask):
    [event] = ask("raw/events")["data"]
    assert event["timestamp"].startswith("2024-01-08T02:00:00")

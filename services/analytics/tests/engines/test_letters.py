"""Two names are the same when every letter is, on every engine.

Left alone, MySQL mixes up capitals, accents, and a space at the end.
"""

import json
from collections.abc import Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

ROWS = [
    ("ann", "signup", "pro"),
    ("Ann", "Signup", "Pro"),
    ("ann", "sígnup", "pró"),
    ("ann ", "signup ", "pro "),
]
AT = "2024-01-05 09:0{}:00"
TABLE = """
    CREATE TABLE events (user_id VARCHAR, event_name VARCHAR, plan VARCHAR,
        timestamp TIMESTAMP) {end};
    INSERT INTO events VALUES {rows}
"""


@pytest.fixture(scope="module", params=["table", "query", "json"])
def connection(api, engine, filled, connected, request) -> Iterator[str]:
    """In a table called events, through a query, and in the keys of a JSON."""
    if request.param == "json":
        events = [
            EventRow(
                user_id=person,
                timestamp=AT.format(minute),
                event_name=event,
                properties=json.dumps({"plan": plan}),
            )
            for minute, (person, event, plan) in enumerate(ROWS)
        ]
        with connected("test_letters", events) as connection:
            yield connection
        return
    rows = [str((*row, AT.format(minute))) for minute, row in enumerate(ROWS)]
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, TABLE.format(end=end, rows=", ".join(rows)))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    settings = {
        "events_table": found["events_table"],
        "events_query": "SELECT * FROM events" if request.param == "query" else "",
        "custom_properties": found["proposed_custom_properties"],
        **found["suggestions"],
    }
    assert api.put(url, json=settings).status_code == 200
    yield connection


@pytest.mark.parametrize(("field", "position"), [("event_name", 1), ("plan", 2)])
def test_each_one_is_counted_apart(ask, field, position):
    counted = ask("pivot", row_dimensions=field, measures="count_events")["data"]
    assert sorted((row[field], row["count_events"]) for row in counted) == sorted(
        (row[position], 1) for row in ROWS
    )


def test_so_are_the_people(ask):
    asked = {"start_date": "2024-01-01", "end_date": "2024-01-31"}
    people = ask("mission-control/metric", metric="unique_users", **asked)
    assert people["current"] == 3
    assert ask("users", limit="10")["total"] == 3


@pytest.mark.parametrize(
    ("field", "value"),
    [("event_name", row[1]) for row in ROWS] + [("plan", row[2]) for row in ROWS],
)
def test_a_condition_keeps_the_one_it_names(ask, field, value):
    kept = ask("raw/events", filters=json.dumps({field: value}))["data"]
    [event] = kept
    position = [row[1 if field == "event_name" else 2] for row in ROWS].index(value)
    assert (event["user_id"], event["event_name"]) == ROWS[position][:2]


def test_a_funnel_goes_through_the_steps_it_names(ask):
    asked = {"start_date": "2024-01-01", "end_date": "2024-01-31"}
    steps = ask("path-funnel", events="signup,sígnup,Signup", **asked)["data"]
    assert [step["users"] for step in steps] == [1, 1, 0]

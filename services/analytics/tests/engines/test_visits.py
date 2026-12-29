"""Half an hour without anything ends a visit, on every engine."""

import json
from collections.abc import Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

MOMENTS = {
    "2024-01-01 10:00:00": 1,
    "2024-01-01 10:30:00": 1,
    "2024-01-01 11:01:00": 2,
    "2024-01-02 11:01:00": 40,  # events in the same second
    "2024-01-02 23:50:00": 1,
    "2024-01-03 00:10:00": 1,
}


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    event = EventRow(user_id="ann", timestamp="", event_name="view", properties="{}")
    events = [
        {**event, "timestamp": moment, "event_name": f"event_{number}"}
        for moment, count in MOMENTS.items()
        for number in range(count)
    ]
    with connected("test_moments", events) as connection:
        yield connection


def test_the_visits_of_a_person(ask):
    visits = ask("raw/sessions")["data"]
    assert [
        (visit["event_count"], float(visit["duration_sec"])) for visit in visits
    ] == [
        (2, 1200),
        (40, 0),
        (2, 0),
        (2, 1800),
    ]


def test_the_pages_of_a_person_follow_each_other(ask):
    """The events of the same second come in the order of their names."""
    pages = [ask("users/ann/events", limit=20, offset=n)["data"] for n in (0, 20, 40)]
    assert [
        (event["timestamp"][:19].replace("T", " "), event["event_name"])
        for page in pages
        for event in page
    ] == [
        (moment, name)
        for moment in sorted(MOMENTS, reverse=True)
        for name in sorted(f"event_{number}" for number in range(MOMENTS[moment]))
    ]


@pytest.mark.parametrize(("day", "number"), [("02", 2), ("03", 0)])
def test_a_visit_counts_on_the_day_it_starts(ask, day, number):
    """Even when only the next day is asked for."""
    question = {"metric": "total_sessions", "end_date": f"2024-01-{day}"}
    alone = ask("mission-control/metric", start_date=f"2024-01-{day}", **question)
    line = ask("mission-control/trend", start_date=f"2024-01-{day}", **question)
    assert alone["current"] == number
    assert sum(point["value"] for point in line["data"]) == number


ALL_THE_TIME = {}
THESE_DAYS = {"start_date": "2024-01-01", "end_date": "2024-01-03"}


@pytest.mark.parametrize("days", [ALL_THE_TIME, THESE_DAYS])
@pytest.mark.parametrize(
    ("metric", "value"),
    [
        ("total_sessions", 2),
        ("avg_events_per_session", 1),
        ("avg_session_duration_sec", 0),
    ],
)
def test_a_filter_only_leaves_the_visits_with_such_events(ask, days, metric, value):
    """Two of her four visits have the event."""
    only = json.dumps({"event_name": "event_1"})
    answer = ask("mission-control/metric", metric=metric, filters=only, **days)
    assert answer["current"] == value


@pytest.fixture
def anonymous(api, connection) -> Iterator[None]:
    """One event of each moment does not say whose it is."""
    url = f"/api/connections/{connection}/schema"
    before = api.get(url).json()
    query = """
        SELECT CASE WHEN event_name <> 'event_0' THEN user_id END AS user_id,
            event_name, timestamp, properties
        FROM test_moments
    """
    assert api.put(url, json={**before, "events_query": query}).status_code == 200
    yield
    api.put(url, json=before)


@pytest.mark.usefixtures("anonymous")
@pytest.mark.parametrize("days", [ALL_THE_TIME, THESE_DAYS])
def test_the_visits_of_nobody_count_with_a_filter_too(ask, days):
    """As they do without a filter, whatever the period."""
    only = json.dumps({"event_name": "event_0"})
    question = {"metric": "total_sessions", "filters": only, **days}
    assert ask("mission-control/metric", **question)["current"] == 4
    line = ask("mission-control/trend", **question)
    assert sum(point["value"] for point in line["data"]) == 4


def test_a_visit_with_many_events_in_a_second_keeps_its_length(connected, api):
    """An engine that only knows whole seconds does not forget one between two events."""
    event = EventRow(user_id="ann", timestamp="", event_name="view", properties="{}")
    moments = [f"2024-01-01 10:00:0{tenths / 10}00000" for tenths in range(0, 60, 6)]
    events = [{**event, "timestamp": moment} for moment in moments]
    with connected("test_close_moments", events) as connection:
        question = {"metric": "avg_session_duration_sec", "connection_id": connection}
        answer = api.get("/api/mission-control/metric", params=question)
    assert answer.json()["current"] == pytest.approx(5.4, abs=0.5)

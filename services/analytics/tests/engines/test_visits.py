"""Half an hour without anything ends a visit, on every engine."""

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


@pytest.mark.parametrize(("day", "number"), [("02", 2), ("03", 0)])
def test_a_visit_counts_on_the_day_it_starts(ask, day, number):
    """Even when only the next day is asked for."""
    question = {"metric": "total_sessions", "end_date": f"2024-01-{day}"}
    alone = ask("mission-control/metric", start_date=f"2024-01-{day}", **question)
    line = ask("mission-control/trend", start_date=f"2024-01-{day}", **question)
    assert alone["current"] == number
    assert sum(point["value"] for point in line["data"]) == number

"""The filters and the dates keep the same events on every page and every engine."""

import json
from collections.abc import Callable
from typing import Any

import pytest

FUNNEL = "page_view,signup,add_to_cart,checkout,purchase"

# The pages that count events, what they ask for, and where the count is.
COUNTED: dict[str, tuple[dict, Callable[[Any], int]]] = {
    "events/top": ({}, lambda body: sum(row["count"] for row in body["data"])),
    "raw/events": ({}, lambda body: body["total"]),
    "users": ({}, lambda body: sum(row["event_count"] for row in body["data"])),
    "pivot": (
        {"measures": "count_events"},
        lambda body: body["data"][0]["count_events"],
    ),
    "path-funnel": (
        {"events": FUNNEL},
        lambda body: sum(step["occurrences"] for step in body["data"]),
    ),
    "mission-control/metric": (
        {"metric": "total_events"},
        lambda body: body["current"],
    ),
    "mission-control/trend": (
        {"metric": "total_events"},
        lambda body: sum(point["value"] for point in body["data"]),
    ),
}


@pytest.fixture
def count(ask) -> Callable[..., int]:
    def count(page: str, **scope: str) -> int:
        question, events_in = COUNTED[page]
        return events_in(ask(page, **question, **scope))

    return count


@pytest.mark.parametrize("page", COUNTED)
@pytest.mark.parametrize(
    ("filters", "events"),
    [
        ({"user_id": "user_005"}, 216),
        ({"user_id": "user_005|user_010"}, 288),
        ({"event_name": "signup"}, 648),
        ({"event_name": "signup|purchase", "user_id": "user_001"}, 144),
    ],
)
def test_people_and_events_are_filters(count, page, filters, events):
    assert count(page, filters=json.dumps(filters)) == events


# On January 8 and 15, from 10:00 to 10:20, five steps with 10, 9, 7, 4 and 4 people.
@pytest.mark.parametrize("page", COUNTED)
@pytest.mark.parametrize(
    ("start", "end", "events"),
    [
        ("2023-01-08T10:05:00", "2023-01-15T10:10:00", 9 + 7 + 4 + 4 + 10 + 9 + 7),
        ("2023-01-08T10:05:00", "2023-01-15", 9 + 7 + 4 + 4 + 34),
        ("2023-01-08", "2023-01-15T10:10:00", 34 + 10 + 9 + 7),
    ],
)
def test_a_time_cuts_the_first_and_the_last_day(count, page, start, end, events):
    assert count(page, start_date=start, end_date=end) == events


@pytest.mark.parametrize(
    ("scope", "times"),
    [
        ({"filters": '{"user_id": "user_005|user_010"}'}, 72),
        ({"start_date": "2023-01-08T10:05:00", "end_date": "2023-01-15T10:10:00"}, 7),
    ],
)
def test_the_paths_follow_the_filters_and_the_times(ask, scope, times):
    ends = {"start_event": "page_view", "end_event": "add_to_cart"}
    paths = ask("path-analysis", **ends, **scope)["data"]
    assert [(path["path"], path["occurrence_count"]) for path in paths] == [
        ("page_view -> signup -> add_to_cart", times)
    ]


def test_the_sessions_are_those_of_the_people_who_match(ask):
    answer = ask("sessions/summary", filters='{"user_id": "user_005"}')
    assert answer["data"][0]["total_sessions"] == 72

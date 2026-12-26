"""The story of a period: its moments, each one with the days of its people."""

import json
from collections.abc import Iterator
from datetime import date, timedelta

import pytest

from services.analytics.tests.engines.dataset import EventRow

# How many people come in each month of 2025, and how many of them search.
MONTHS = [(20, 3), (30, 4), (28, 4), (31, 3), (66, 36), (62, 33), (140, 78), (24, 13)]
FIRST, LAST = date(2025, 1, 12), date(2025, 8, 14)
BUSY = date(2025, 1, 19)  # 12 of the people of January come on this day


def visits() -> Iterator[EventRow]:
    number = 0
    for month, (people, search) in enumerate(MONTHS, 1):
        start = max(date(2025, month, 1), FIRST)
        days = 14 if month == 8 else 20
        for one in range(people):
            number += 1
            day = BUSY if month == 1 and one > 8 else start + timedelta(one % days)
            yield visit(number, day, "home", 9)
            if one >= people - search:
                yield visit(number, day, "search", 10)


def visit(number: int, day: date, event: str, hour: int) -> EventRow:
    return EventRow(
        user_id=f"visitor{number:03}",
        timestamp=f"{day} {hour:02}:00:00",
        event_name=event,
        properties=json.dumps({"country": "FR" if number % 3 else "US"}),
    )


# The first visitor of February comes back in July.
AGAIN = EventRow(
    user_id="visitor021",
    timestamp="2025-07-30 12:00:00",
    event_name="docs",
    properties=json.dumps({"country": "US"}),
)
EVENTS = [*visits(), AGAIN]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_story", EVENTS) as connection:
        yield connection


def month(number: int) -> dict:
    last = date(2025, number + 1, 1) - timedelta(1)
    return {"from": f"2025-{number:02}-01", "to": str(last)}


def test_it_tells_what_happened_since_the_first_event(ask):
    story = ask("story")
    assert all("SELECT" in sql for sql in story.pop("sql"))
    assert story == {
        "unit": "month",
        "days": {"from": "2025-01-12", "to": "2025-08-14"},
        "people": 401,
        "once": 226,
        "moments": [
            {
                "kind": "start",
                **month(1),
                "people": 20,
                "first_day": "2025-01-12",
                "is_record": False,
                "day": {
                    "from": "2025-01-19",
                    "to": "2025-01-19",
                    "people": 12,
                    "is_record": True,
                },
            },
            {
                "kind": "quiet",
                "from": "2025-02-01",
                "to": "2025-04-30",
                "people": 89,
                "each": 30,
            },
            {
                "kind": "rise",
                **month(5),
                "people": 66,
                "before": {**month(4), "people": 31},
                "until": None,
            },
            {
                "kind": "record",
                **month(7),
                "people": 141,
                "before": {**month(6), "people": 62},
            },
        ],
        "change": {
            "event": "search",
            "from": "2025-05-01",
            "to": "2025-08-31",
            "is_new": False,
            "by_others": False,
            "people": 160,
            "of": 293,
            "before": {"people": 14, "of": 109},
        },
    }


def test_its_numbers_are_those_of_the_threads_they_open(ask):
    story = ask("story")
    for one in [*story["moments"], story["change"]]:
        days = {"from": one["from"], "to": one["to"]}
        did = [{"did": one["event"]}] if "event" in one else []
        assert ask("thread", thread=json.dumps([days, *did]))["people"] == one["people"]


def test_the_start_is_where_the_events_start(ask):
    """A period that starts later has no first event to tell."""
    kinds = [
        one["kind"]
        for one in ask("story", start_date="2025-02-01", end_date="2025-08-31")[
            "moments"
        ]
    ]
    assert "start" not in kinds
    [start, *_] = ask("story", start_date="2024-06-01", end_date="2025-08-31")[
        "moments"
    ]
    assert (start["kind"], start["first_day"]) == ("start", "2025-01-12")


def test_a_short_period_is_told_by_weeks_or_days(ask):
    weeks = ask("story", start_date="2025-04-01", end_date="2025-06-30")
    assert weeks["unit"] == "week"
    days = ask("story", start_date="2025-01-12", end_date="2025-01-31")
    assert days["unit"] == "day"
    assert [(one["kind"], one["from"], one["people"]) for one in days["moments"]] == [
        ("start", "2025-01-12", 1),
        ("record", "2025-01-19", 12),
    ]


def test_it_is_about_the_people_and_the_conditions_of_the_page(ask):
    french = ask("story", filters=json.dumps({"country": "FR"}))
    assert french["people"] == 268
    who = json.dumps([{"thread": [{"did": "search"}]}])
    assert ask("story", people=who)["people"] == 174


def test_nobody_has_no_story(ask):
    story = ask("story", start_date="2020-01-01", end_date="2020-12-31")
    assert (story["people"], story["moments"], story["change"]) == (0, [], None)

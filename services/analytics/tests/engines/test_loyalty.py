"""On how many days each person came, and since when they are away."""

import json
from collections.abc import Iterator
from datetime import date, timedelta

import pytest

from services.analytics.analyses import loyalty
from services.analytics.tests.engines.dataset import EventRow

FIRST, LAST = date(2025, 1, 1), date(2025, 3, 31)
# The days of each person, counted from the first one.
DAYS = {
    "ada": [0, 7, 14, 21, 28, 35, 42, 89],
    "bob": [2],
    "cleo": [31, 78],
    "dan": [89],
    "eve": [4, 5, 40],
    "fay": [60],
}
# When they buy something: ada came again on the last day, without buying.
BUYS = {"ada": [0, 7, 14, 21, 28, 35, 42], "cleo": [31], "eve": [5, 40]}
EVENTS = [
    EventRow(
        user_id=person,
        timestamp=f"{FIRST + timedelta(day)} {hour:02}:00:00",
        event_name=event,
        properties=json.dumps({"country": "FR" if person < "d" else "US"}),
    )
    for event, all_days in (("open", DAYS), ("buy", BUYS))
    for person, days in all_days.items()
    for day in days
    for hour in (9, 21)  # twice in a day is one day
]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_loyalty", EVENTS) as connection:
        yield connection


PERIOD = {"start_date": str(FIRST), "end_date": str(LAST)}


def groups(answer: dict) -> dict[int, tuple[int, int, int]]:
    return {
        one["days"]: (one["here"], one["away"], one["gone"])
        for one in answer["groups"]
        if one["here"] + one["away"] + one["gone"]
    }


def test_it_says_how_often_people_came_and_who_is_still_here(ask):
    answer = ask("loyalty", **PERIOD)
    assert all("SELECT" in sql for sql in answer.pop("sql"))
    assert answer == {
        "first": "2025-01-01",
        "last": "2025-03-31",
        "window": 30,
        "people": 6,
        "groups": [
            {"days": 1, "here": 1, "away": 1, "gone": 1},
            {"days": 2, "here": 0, "away": 1, "gone": 1},
            {"days": 7, "here": 1, "away": 0, "gone": 0},
            {"days": 30, "here": 0, "away": 0, "gone": 0},
            {"days": 100, "here": 0, "away": 0, "gone": 0},
        ],
        "crowd": [[person, days] for person, days in DAYS.items()],
    }


def test_a_period_only_knows_its_own_days(ask):
    """In January, ada came on five days and cleo has not come yet."""
    answer = ask("loyalty", start_date="2025-01-01", end_date="2025-01-31")
    assert answer["last"] == "2025-01-31"
    assert groups(answer) == {1: (0, 1, 0), 2: (0, 2, 0)}
    assert dict(answer["crowd"]) == {
        "ada": [0, 7, 14, 21, 28],
        "bob": [2],
        "eve": [4, 5],
    }


def test_without_dates_it_goes_from_the_first_event_to_the_last(ask):
    answer = ask("loyalty")
    assert (answer["first"], answer["last"]) == ("2025-01-01", "2025-03-31")


def test_it_starts_with_the_first_event_of_a_long_period(ask):
    answer = ask("loyalty", start_date="2024-01-01", end_date="2025-04-10")
    assert (answer["first"], answer["last"]) == ("2025-01-01", "2025-04-10")
    assert groups(answer) == {1: (0, 1, 2), 2: (0, 1, 1), 7: (0, 1, 0)}


def test_it_has_the_conditions_of_the_question(ask):
    answer = ask("loyalty", **PERIOD, filters='{"country": "US"}')
    assert [person for person, _ in answer["crowd"]] == ["dan", "eve", "fay"]


def test_its_people_have_a_thread_even_when_a_single_event_counts(ask):
    """Those who bought on 7 days or more, and not in the last 30 days."""
    answer = ask("loyalty", **PERIOD, filters='{"event_name": "buy"}')
    assert groups(answer) == {1: (0, 0, 1), 2: (0, 0, 1), 7: (0, 0, 1)}
    bought, often = {"did": "buy"}, {"days": 7, "event": "buy"}
    lately = {"from": "2025-03-02", "to": "2025-03-31"}
    since = {**lately, "event": "buy", "not": True}

    def people(*thread: dict) -> int:
        return ask("thread", **PERIOD, thread=json.dumps(thread))["people"]

    assert people(bought, often, since) == 1
    assert people(bought, often, {**lately, "not": True}) == 0  # ada came
    assert people(bought, {"days": 2, "event": "buy", "not": True}, since) == 1
    assert people(bought, {"days": 2, "not": True}, since) == 0  # cleo came twice


def test_a_crowd_is_drawn_with_some_of_them(ask, monkeypatch):
    """The same number of people between two of those who are drawn."""
    monkeypatch.setattr(loyalty, "MOST", 3)
    answer = ask("loyalty", **PERIOD)
    assert answer["people"] == 6
    assert answer["crowd"] == [
        [person, DAYS[person]] for person in ("ada", "cleo", "eve")
    ]


def test_nobody_came(ask):
    answer = ask("loyalty", start_date="2020-01-01", end_date="2020-01-31")
    assert (answer["people"], answer["groups"], answer["crowd"]) == (0, [], [])

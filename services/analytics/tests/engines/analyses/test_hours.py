"""At what time people come: on an average day, and on each day of the week."""

from datetime import date, timedelta

import pytest

from services.analytics.tests.engines.analyses.conftest import EVENTS, event

WEEK = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]


def people_at(answer: dict, hour: str) -> dict:
    """``{"All week": 0.5, "Monday": 1}``: the days when somebody came at this hour."""
    [row] = [row for row in answer["rows"] if row[0] == hour]
    names = [column["name"] for column in answer["columns"]]
    return {name: number for name, number in zip(names, row, strict=True) if number} | {
        "Hour": hour
    }


def test_the_people_of_an_average_day_hour_by_hour(analyse):
    """From January 5 to January 21: 17 days, and three of them are Mondays."""
    answer = analyse("hours")
    columns = [column["name"] for column in answer["columns"]]
    assert columns == ["Hour", "All week", *WEEK]
    assert [row[0] for row in answer["rows"]] == [f"{at:02}:00" for at in range(24)]
    assert people_at(answer, "10:00") == {
        "Hour": "10:00",
        "All week": 9 / 17,
        # Ann did two things on January 5: she is one person, on one day.
        "Monday": 1,
        "Tuesday": 5 / 3,
        "Wednesday": 1 / 3,
    }
    assert people_at(answer, "11:00") == {"Hour": "11:00"}


def test_it_says_when_they_come_and_when_nobody_does(analyse):
    answer = analyse("hours")
    assert answer["title"] == "10:00 is the busiest hour"
    assert answer["detail"] == (
        "On average, 1 person every 2 days at 10:00. "
        "The hours are those of the warehouse, most often UTC."
    )


def test_only_the_hours_of_one_event_count(analyse):
    """The days are still all those when something happened."""
    answer = analyse("hours", event="sign up")
    assert people_at(answer, "10:00") == {
        "Hour": "10:00",
        "All week": 3 / 17,
        "Monday": 2 / 3,
        "Tuesday": 1 / 3,
    }
    assert analyse("hours", event="refund")["title"] == "Nobody did “refund”"


def test_a_thread_finds_those_of_each_day(analyse, follow):
    behind = {"analysis": "hours", "row": "10:00"}
    found = {
        name: follow({**behind, "count": name})["people"]
        for name in ["All week", *WEEK]
    }
    assert found == {
        **dict.fromkeys(WEEK, 0),
        "All week": 4,
        "Monday": 3,
        "Tuesday": 2,
        "Wednesday": 1,
    }


@pytest.mark.parametrize(("hour", "first"), [("18:00", 5), ("08:00", 6)])
def test_an_hour_that_nobody_can_know_is_not_an_empty_one(ask, connected, hour, first):
    """The first event is on a Monday at nine, and the last one on a Wednesday at noon.

    What came before is not known, and what comes after is still to come. A date in the
    next century changes nothing.
    """
    days = [date(2026, 1, first) + timedelta(day) for day in range(16)]
    gus = [event("gus", f"{day} {hour}:00", "visit", None) for day in days]
    typo = event("gus", "2099-01-05 10:00:00", "visit", None)
    with connected("test_hours", [*EVENTS, *gus, typo]) as connection:
        answer = ask(
            "analyses/hours", connection_id=connection, start_date="2026-01-05"
        )
    assert people_at(answer, hour) == {
        "Hour": hour,
        "All week": 1,
        **dict.fromkeys(WEEK, 1),
    }


@pytest.mark.parametrize(
    ("timed", "title"),
    [
        (EVENTS, "10:00 is the busiest hour"),
        ([], "These events have a day, but no time"),
    ],
)
def test_a_day_without_a_time_is_not_midnight(ask, connected, timed, title):
    days = [event(f"client{n}", "2026-01-12 00:00:00", "paid", None) for n in range(30)]
    with connected("test_hours", timed + days) as connection:
        answer = ask("analyses/hours", connection_id=connection)
    assert answer["title"] == title
    assert [row[1:] for row in answer["rows"][:1]] == [8 * [0]] * bool(timed)

"""What the story of a period must not let people believe."""

from collections.abc import Iterator
from datetime import date, timedelta

import pytest

from services.analytics.tests.engines.dataset import EventRow

MONTHS, NEW = range(1, 9), 20  # people arrive each month, and all of them stay
# As many people each week, but for one day: twice as many as on another Monday.
FIRST, LAST = date(2019, 3, 4), date(2019, 4, 14)
RUSH, USUAL, MANY = date(2019, 3, 11), 12, 30
LAUNCH = FIRST - timedelta(1)  # a Sunday: the first week only has this day


def visits() -> Iterator[EventRow]:
    for arrived in MONTHS:
        for one in range(NEW):
            person, day = f"member{arrived}{one:02}", f"{one + 1:02}"
            yield row(person, f"2025-{arrived:02}-{day} 09:00:00", "joined")
            for month in range(arrived, MONTHS.stop):
                yield row(person, f"2025-{month:02}-{day} 10:00:00", "home")


def imports() -> Iterator[EventRow]:
    """Some of those who arrive import their data, once: 8 of them, then 11."""
    for arrived in range(1, 11):
        for one in range(NEW):
            person, day = f"client{arrived}{one:02}", f"{one + 1:02}"
            if one < (8 if arrived < 3 else 11):
                yield row(person, f"2024-{arrived:02}-{day} 09:00:00", "imported")
            for month in range(arrived, 11):
                yield row(person, f"2024-{month:02}-{day} 10:00:00", "home")


def calm() -> Iterator[EventRow]:
    for number in range((LAST - LAUNCH).days + 1):
        day = LAUNCH + timedelta(number)
        for one in range(MANY if day in (LAUNCH, RUSH) else USUAL):
            yield row(f"guest{number:02}{one:02}", f"{day} 09:00:00", "home")


def row(person: str, moment: str, event: str) -> EventRow:
    return EventRow(user_id=person, timestamp=moment, event_name=event, properties="{}")


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    events = [*imports(), *calm(), *visits()]
    with connected("test_story_is_fair", events) as connection:
        yield connection


@pytest.mark.parametrize("since", ["2025-01-01", "2025-03-01"])
def test_more_people_who_know_the_place_is_not_a_change(ask, since):
    """Each month, more of them have joined before. Those who arrive all do it."""
    story = ask("story", start_date=since, end_date="2025-08-31")
    assert story["change"] is None


def test_what_is_done_once_is_not_done_less(ask):
    """Each month a smaller share of the people do it, but in all a larger one has."""
    story = ask("story", start_date="2024-01-01", end_date="2024-10-31")
    assert story["change"] is None


def test_a_week_that_only_has_the_first_day_does_not_say_it_twice(ask):
    start = ask("story", end_date=str(LAST))["moments"][0]
    assert (start["kind"], start["first_day"]) == ("start", str(LAUNCH))
    assert start["people"] == MANY and "day" not in start


def test_what_is_steady_can_have_a_busy_day(ask):
    [steady] = ask("story", start_date=str(FIRST), end_date=str(LAST))["moments"]
    assert steady["kind"] == "steady"
    assert steady["day"] == {
        "from": str(RUSH),
        "to": str(RUSH),
        "people": MANY,
        "usual": USUAL,
    }


def test_a_calm_time_has_no_busy_day(ask):
    after = str(RUSH + timedelta(1))
    [steady] = ask("story", start_date=after, end_date=str(LAST))["moments"]
    assert steady["kind"] == "steady" and "day" not in steady

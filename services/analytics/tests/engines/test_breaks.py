"""What goes wrong: a step that breaks for some people, and people who no longer come."""

import json
from collections.abc import Iterator
from datetime import date, timedelta

import pytest

from services.analytics.tests.engines.dataset import EventRow

NOTHING = {"breaks": [], "better": None}
WEEK = timedelta(days=7)
FIRST, WEEKS = date(2025, 1, 6), 16
LAST = FIRST + WEEKS * WEEK - timedelta(days=1)  # the day after is not over
PEOPLE = 80
# From this week on, half of the people have a new version. On Android, it breaks a step.
NEW_VERSION = 9
# One of the companies stops coming, but for two of its people.
LEAVES, COMPANY = 12, "Initech"
COMPANIES = (
    "Acme",
    "Globex",
    "Hooli",
    COMPANY,
    "Umbrella",
    "Vandelay",
    "Wonka",
    "Zorg",
)


def week(number: int) -> str:
    return str(FIRST + number * WEEK)


def quizzes() -> Iterator[EventRow]:
    """Everybody starts a quiz each week, and finishes four in five of them.

    One of them finishes the others two days later: it is too late. Those who leave have
    the same first name, and it is nobody's group. A device has the same people as its
    platform: one name is enough.
    """
    for number in range(WEEKS):
        for one in range(PEOPLE):
            company = COMPANIES[one // 10]
            leaves = company == COMPANY and one % 10 < 8
            if leaves and number >= LEAVES:
                continue
            is_new = number >= NEW_VERSION and one % 4 < 2
            who = {
                "platform": "Android" if one % 2 else "iPhone",
                "device": "Pixel" if one % 2 else "Mini",
                "version": "2.0" if is_new else "1.0",
                "customer_name": company,
                "first_name": "Ann" if leaves else "Bob" if one % 3 else "Eve",
            }
            day = FIRST + number * WEEK + timedelta(one % 7)
            yield row(one, day, "10:00", "quiz_started", who)
            is_fifth = (one // 4 + number) % 5 == 0
            if is_fifth == (is_new and who["platform"] == "Android"):
                yield row(one, day, "10:05", "quiz_finished", who)
            elif one == 1:
                yield row(one, day + timedelta(2), "10:05", "quiz_finished", who)
    yield row(0, LAST + timedelta(1), "09:00", "quiz_started", {})


def row(one: int, day: date, hour: str, event: str, who: dict) -> EventRow:
    return EventRow(
        user_id=f"player{one:02}",
        timestamp=f"{day} {hour}:00",
        event_name=event,
        properties=json.dumps(who),
    )


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_breaks", list(quizzes())) as connection:
        yield connection


def test_it_finds_the_step_that_breaks_and_for_whom(ask):
    step, _ = ask("breaks")["breaks"]
    weeks = step.pop("weeks")
    assert "SELECT" in step.pop("sql")
    assert step == {
        "kind": "step",
        "start": "quiz_started",
        "end": "quiz_finished",
        "group": {"platform": "Android", "version": "2.0"},
        "from": week(NEW_VERSION),
        "to": str(LAST),
        "people": 20,
        "share": pytest.approx(27 / 132),
        "elsewhere": pytest.approx(317 / 396),
        # Nobody had this version.
        "before": None,
    }
    assert [one["from"] for one in weeks] == [week(number) for number in range(WEEKS)]
    assert weeks[0] == {"from": week(0), "share": None, "elsewhere": 0.8}
    assert weeks[NEW_VERSION]["share"] == pytest.approx(0.2)


def test_it_finds_the_people_who_no_longer_come(ask):
    _, people = ask("breaks")["breaks"]
    weeks = people.pop("weeks")
    assert "SELECT" in people.pop("sql")
    assert people == {
        "kind": "people",
        "group": {"customer_name": COMPANY},
        "from": week(LEAVES),
        "to": str(LAST),
        "came": {"from": week(LEAVES - 4), "to": "2025-03-30"},
        "away": {"from": week(WEEKS - 3), "to": str(LAST)},
        "people": 10,
        "gone": 8,
        "elsewhere": 0,
    }
    assert [one["people"] for one in weeks] == LEAVES * [10] + (WEEKS - LEAVES) * [2]


def test_they_are_the_people_of_a_thread(ask):
    """A click on them opens it, and it has to say the same numbers."""
    _, people = ask("breaks")["breaks"]
    were = [people["came"], {"is": "customer_name", "value": COMPANY}]
    gone = [*were, {**people["away"], "not": True}]
    assert [
        ask("thread", thread=json.dumps(one))["people"] for one in (were, gone)
    ] == [
        people["people"],
        people["gone"],
    ]


@pytest.mark.parametrize(
    "asked",
    [
        {"end_date": week(NEW_VERSION)},  # before anything goes wrong
        {"end_date": "2025-01-20"},  # nobody knows yet what is usual
        {"end_date": "2024-12-31"},  # nothing at all
        {"filters": json.dumps({"platform": "iPhone", "customer_name": "Acme"})},
    ],
)
def test_it_says_nothing_when_nothing_is_wrong(ask, asked):
    assert ask("breaks", **asked) == NOTHING


def test_it_only_looks_at_the_people_of_the_page(ask):
    [step] = ask("breaks", filters=json.dumps({"platform": "Android"}))["breaks"]
    assert (step["kind"], step["group"]) == ("step", {"version": "2.0"})
    assert step["people"] == 20
    everybody = json.dumps({"platform": None})
    assert ask("breaks", filters=everybody) == ask("breaks")


def new_phones() -> Iterator[EventRow]:
    """Everybody comes each week. The people of one company change their phone."""
    for number in range(WEEKS):
        for one in range(PEOPLE):
            company = COMPANIES[one // 10]
            has_changed = company == COMPANY and number >= LEAVES
            who = {
                "platform": "iPhone" if has_changed else "Android",
                "customer_name": company,
            }
            day = FIRST + number * WEEK + timedelta(one % 7)
            yield row(one, day, "10:00", "quiz_started", who)


def test_it_does_not_say_that_people_left_when_it_only_sees_a_part_of_them(
    ask, connected
):
    """They no longer come on Android, and they still come."""
    with connected("test_new_phones", list(new_phones())) as here:
        for platform in (None, "Android"):
            asked = json.dumps({"platform": platform})
            found = ask("breaks", connection_id=here, filters=asked)
            assert found == NOTHING


def test_a_property_that_cannot_be_read_hides_nothing(api, ask, connected):
    """Most engines cannot read a name with a quote: the page has the others."""
    events = list(quizzes())
    for event in events:
        said = event["properties"].replace("first_name", "coach's")
        event["properties"] = said.replace("Ann", "Bob")
    with connected("test_odd_names", events) as odd:
        columns = api.get(f"/api/connections/{odd}/schema").json()["custom_properties"]
        assert "coach's" in [column["name"] for column in columns]
        found = ask("breaks", connection_id=odd)["breaks"]
    assert [one["group"] for one in found] == [
        {"platform": "Android", "version": "2.0"},
        {"customer_name": COMPANY},
    ]

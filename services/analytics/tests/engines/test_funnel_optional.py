"""A funnel with a step that people can skip: with it, without it, and stopped there."""

import json
from collections.abc import Callable, Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

# Who, on which device, and what they did at which time.
STORY = {
    ("ann", "phone"): "10:00 cart, 10:05 checkout, 10:10 pay, 11:00 review",
    ("bob", "phone"): "10:00 cart, 10:05 checkout, 10:10 refused, 10:15 pay",
    # She never pays: what she does next is not in the funnel.
    ("cat", "phone"): "10:00 cart, 10:05 checkout, 10:10 refused, 11:00 review",
    ("dan", "laptop"): "10:00 cart, 10:05 checkout",
    # They are already there when it is refused.
    ("eve", "laptop"): "10:00 cart, 10:05 checkout, 10:10 pay, 10:20 refused",
    # It was before the step before.
    ("fay", "laptop"): "10:00 cart, 10:02 refused, 10:05 checkout, 10:10 pay",
    # The same moment counts, and twice is once.
    ("gus", "laptop"): "10:00 cart, 10:05 checkout, 10:10 refused, 10:10 pay",
    (
        "ivy",
        "phone",
    ): "10:00 cart, 10:05 checkout, 10:10 refused, 10:20 refused, 10:30 pay",
    # They paid for something else, before.
    ("jon", "phone"): "10:00 cart, 10:01 pay, 10:05 checkout, 10:10 refused",
    ("kim", "phone"): "10:00 cart",
}
EVENTS = [
    EventRow(
        user_id=who,
        timestamp=f"2026-11-03 {moment}:00",
        event_name=what,
        properties=json.dumps({"device": device}),
    )
    for (who, device), story in STORY.items()
    for moment, what in (event.split() for event in story.split(", "))
]
STEPS = ["cart", "checkout", "refused", "pay"]
REFUSED = 2  # its place


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_funnel_optional", EVENTS) as connection:
        yield connection


@pytest.fixture
def went(ask) -> Callable[..., dict]:
    """The funnel of these steps, with or without a refusal."""

    def went(steps: list[str] = STEPS, optional: str = "3", **asked: str) -> dict:
        return ask("path-funnel", events=",".join(steps), optional=optional, **asked)

    return went


def users(answer: dict) -> list[int]:
    return [step["users"] for step in answer["data"]]


def test_some_people_go_through_it_and_others_do_not(went):
    answer = went()
    assert users(answer) == [10, 9, 5, 6]
    assert answer["data"][REFUSED] == {
        "step": 3,
        "event": "refused",
        "optional": True,
        "occurrences": 8,
        "users": 5,
        # Bob, Gus and Ivy.
        "went_on": 3,
        "step_conversion_rate": 55.56,
        "overall_conversion_rate": 50.0,
        # Nobody stops for not doing it.
        "dropoff_rate": 0,
        "dropoff_users": 0,
    }


def test_the_other_steps_are_as_without_it(ask, went):
    alone = ask("path-funnel", events="cart,checkout,pay")["data"]
    before, after, _, end = went()["data"]
    assert [before, after, {**end, "step": 3}] == alone


def test_even_when_the_same_event_is_a_step_later(ask, went):
    """Gus is refused and pays at the same moment: his only payment counts."""
    alone = ask("path-funnel", events="cart,refused,pay")
    cart, _, refused, pay = users(went(["cart", "pay", "refused", "pay"], optional="2"))
    assert [cart, refused, pay] == users(alone) == [10, 7, 4]


def test_the_step_after_the_next_one_is_only_for_those_who_got_there(went):
    assert users(went([*STEPS, "review"])) == [10, 9, 5, 6, 1]


def test_each_group_has_its_own(went):
    answer = went(by="device")
    assert answer["groups"] == [
        {"value": "phone", "users": [6, 5, 4, 3], "went_on": [None, None, 2, None]},
        {"value": "laptop", "users": [4, 4, 1, 3], "went_on": [None, None, 1, None]},
    ]
    assert users(answer) == users(went())


def test_two_steps_that_people_can_skip(went):
    steps = ["cart", "refused", "checkout", "refused", "pay"]
    answer = went(steps, optional="2,4", by="device")
    # Only Fay is refused before the checkout.
    assert users(answer) == [10, 1, 9, 5, 6]
    assert [step.get("went_on") for step in answer["data"]] == [None, 1, None, 3, None]


def test_once_is_not_twice(went):
    """Nobody has a second cart, and only Ivy is refused twice."""
    assert users(went(["cart", "cart", "checkout"], optional="2")) == [10, 0, 9]
    steps = ["cart", "refused", "refused", "pay"]
    assert users(went(steps, optional="3")) == [10, 7, 1, 4]


def test_its_people_are_those_of_a_thread(ask, went):
    def pulled(*stitches: dict) -> int:
        thread = [{"did": "cart"}, {"did": "checkout"}, *stitches]
        return ask("thread", thread=json.dumps(thread))["people"]

    on_the_way = {"did": "refused", "before": "pay"}
    _, _, refused, paid = went()["data"]
    assert pulled(on_the_way) == refused["users"]
    assert pulled(on_the_way, {"did": "pay"}) == refused["went_on"]
    straight = pulled({**on_the_way, "not": True}, {"did": "pay"})
    assert straight == paid["users"] - refused["went_on"]


def test_its_sql_gives_the_same_numbers(run, went):
    answer = went(by="device")
    rows = [
        (row[0], [int(number) for number in row[1:6]]) for row in run(answer["sql"][0])
    ]
    assert rows == [("phone", [6, 5, 4, 3, 2]), ("laptop", [4, 4, 1, 3, 1])]


@pytest.mark.parametrize(
    ("steps", "optional", "why"),
    [
        pytest.param("cart,refused,pay", "1", "step 1", id="the first one"),
        pytest.param("cart,refused,pay", "3", "step 3", id="the last one"),
        pytest.param("cart,refused,pay", "7", "step 7", id="no such step"),
        pytest.param("cart,refused,review,pay", "2,3", "step 2", id="two in a row"),
        pytest.param("cart,pay,pay", "2", "step 2", id="the same as the next one"),
        pytest.param("cart,refused,pay", "refused", "'refused'", id="not a number"),
    ],
)
def test_some_steps_cannot_be_skipped(api, connection, steps, optional, why):
    asked = {"connection_id": connection, "events": steps, "optional": optional}
    refused = api.get("/api/path-funnel", params=asked)
    assert refused.status_code == 400
    assert refused.json()["detail"].endswith(why)

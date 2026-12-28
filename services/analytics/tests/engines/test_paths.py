"""The paths that people take: same steps, same times, same people on every engine."""

import json
from collections.abc import Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

# One line for each visit: half an hour without anything ends it.
VISITS = [
    ("ann", "2024-03-04", "10:00:00 view, 10:01:00 cart, 10:03:00 pay"),
    ("ann", "2024-03-05", "09:00:00 view, 09:00:30 cart"),
    ("bob", "2024-03-04", "10:00:00 view, 10:10:00 cart"),
    ("bob", "2024-03-04", "10:50:00 pay"),
    ("cat", "2024-03-04", "10:00:00 pay"),
    # Two events at once: in the order of their names.
    ("dan", "2024-03-06", "12:00:00 pay, 12:00:00 cart"),
]
EVENTS = [
    EventRow(
        user_id=person,
        timestamp=f"{day} {step.split()[0]}",
        event_name=step.split()[1],
        properties="{}",
    )
    for person, day, steps in VISITS
    for step in steps.split(", ")
]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_steps", EVENTS) as connection:
        yield connection


@pytest.mark.parametrize(
    ("question", "paths"),
    [
        pytest.param(
            {},
            [
                ("cart -> pay", 3, 3, 840),
                ("view -> cart", 3, 2, 230),
                ("pay -> view", 1, 1, 82620),
            ],
            id="over the whole period",
        ),
        pytest.param(
            {"group_by": "session_id"},
            [("view -> cart", 3, 2, 230), ("cart -> pay", 2, 2, 60)],
            id="within one visit",
        ),
        pytest.param(
            {"group_by": "session_id", "max_path_length": 5},
            [
                ("view -> cart", 3, 2, 230),
                ("cart -> pay", 2, 2, 60),
                ("view -> cart -> pay", 1, 1, 180),
            ],
            id="up to five steps",
        ),
        pytest.param(
            {"min_path_length": 3, "max_path_length": 3},
            [
                ("view -> cart -> pay", 2, 2, 1590),
                ("cart -> pay -> view", 1, 1, 82740),
                ("pay -> view -> cart", 1, 1, 82650),
            ],
            id="three steps",
        ),
        pytest.param(
            {"min_path_length": 5, "max_path_length": 7},
            [("view -> cart -> pay -> view -> cart", 1, 1, 82830)],
            id="the longest",
        ),
        pytest.param(
            {"start_event": "view", "end_event": "pay", "max_path_length": 5},
            [("view -> cart -> pay", 2, 2, 1590)],
            id="from one event to another",
        ),
        pytest.param(
            {"max_time_between_events": "10", "time_unit": "minutes"},
            [("view -> cart", 3, 2, 230), ("cart -> pay", 2, 2, 60)],
            id="ten minutes at most between two steps",
        ),
        pytest.param(
            {"max_time_between_events": "2", "time_unit": "minutes", "end_event": "pay"}
            | {"max_path_length": 5},
            [("cart -> pay", 2, 2, 60), ("view -> cart -> pay", 1, 1, 180)],
            id="two minutes at most between two steps",
        ),
        pytest.param({"top_n": 1}, [("cart -> pay", 3, 3, 840)], id="the most common"),
    ],
)
def test_the_paths_and_their_figures(ask, question, paths):
    """How many times, by how many people, in how many seconds."""
    found = ask("path-analysis", **{"max_path_length": 2, **question})["data"]
    assert [
        (
            path["path"],
            path["occurrence_count"],
            path["unique_users"],
            path["avg_time_to_complete"],
        )
        for path in found
    ] == paths


def test_the_share_of_a_path(ask):
    paths = ask("path-analysis", max_path_length=2, top_n=2)["data"]
    assert [path["percentage_of_total"] for path in paths] == [42.86, 42.86]


def test_its_sql_gives_the_same_figures(ask, run):
    answer = ask("path-analysis", start_event="view", max_time_between_events=600)
    figures = [(path["path"], path["avg_time_to_complete"]) for path in answer["data"]]
    assert [(row[0], float(row[5])) for row in run(answer["sql"])] == figures


@pytest.mark.parametrize(
    ("events", "people"),
    [
        pytest.param(["view", "cart", "pay"], [2, 2, 2], id="one after the other"),
        pytest.param(["view", "view"], [2, 1], id="once is not twice"),
        # For dan, the cart and the payment are one moment: there is no second cart.
        pytest.param(["cart", "pay", "cart"], [3, 3, 1], id="back to the first one"),
    ],
)
def test_a_funnel_and_a_thread_count_the_same_people(ask, events, people):
    steps = ask("path-funnel", events=",".join(events))["data"]
    assert [step["users"] for step in steps] == people
    thread = [{"did": event} for event in events]
    lines = [thread[:number] for number in range(1, len(thread) + 1)]
    pulled = [ask("thread", thread=json.dumps(line)) for line in lines]
    assert [line["people"] for line in pulled] == people

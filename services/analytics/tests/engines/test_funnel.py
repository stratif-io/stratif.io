"""A funnel for each group: who people are is what their first step says."""

import json
from collections.abc import Callable, Iterator

import pytest

from services.analytics.analyses import funnel
from services.analytics.tests.engines.dataset import EventRow

# Who, when, what, and on which device when we know it.
STORY = [
    ("ann", "03 10:00:00", "cart", "phone"),
    ("ann", "03 10:05:00", "checkout", "phone"),
    ("ann", "03 10:10:00", "pay", "laptop"),
    # The first time counts, whatever comes next.
    ("bob", "03 10:00:00", "cart", "phone"),
    ("bob", "03 10:05:00", "cart", "laptop"),
    ("bob", "03 10:10:00", "checkout", "laptop"),
    ("cat", "04 10:00:00", "cart", "phone"),
    ("dan", "04 10:00:00", "cart", "laptop"),
    ("dan", "04 10:05:00", "checkout", "laptop"),
    ("dan", "05 10:10:00", "pay", "laptop"),
    ("eve", "04 10:00:00", "cart", None),
    ("eve", "04 10:05:00", "checkout", "laptop"),
    # Two carts at the same moment: the one that says it.
    ("fay", "04 10:00:00", "cart", None),
    ("fay", "04 10:00:00", "cart", "laptop"),
    ("gus", "04 10:00:00", "cart", "tablet"),
    ("hal", "04 10:00:00", "checkout", "phone"),
    ("hal", "04 10:05:00", "cart", "phone"),
]
EVENTS = [
    EventRow(
        user_id=who,
        timestamp=f"2026-11-{when}",
        event_name=what,
        properties=json.dumps({"device": device} if device else {}),
    )
    for who, when, what, device in STORY
]
STEPS = ["cart", "checkout", "pay"]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_funnel", EVENTS) as connection:
        yield connection


@pytest.fixture
def groups(ask) -> Callable[..., list[tuple]]:
    """How many people of each group did each step."""

    def groups(**asked: str) -> list[tuple]:
        answer = ask("path-funnel", events=",".join(STEPS), by="device", **asked)
        return [(one["value"], one["users"]) for one in answer["groups"]]

    return groups


def test_each_group_has_its_own_funnel(ask, groups):
    assert groups() == [
        ("phone", [4, 2, 1]),
        ("laptop", [2, 1, 1]),
        ("tablet", [1, 0, 0]),
        (None, [1, 1, 0]),
    ]


def test_the_groups_are_parts_of_the_whole(ask):
    asked = {"events": ",".join(STEPS)}
    alone, split = ask("path-funnel", **asked), ask("path-funnel", by="device", **asked)
    assert [step["users"] for step in alone["data"]] == [8, 4, 2]
    assert split["data"] == alone["data"]
    assert split["others"] is None
    assert "groups" not in alone


def test_a_group_has_the_same_people_as_a_thread(ask, groups):
    for value, users in groups():
        has_it = {"is": "device", "value": value, "step": True}
        thread = [{"did": "cart"}, has_it, {"did": "checkout"}, {"did": "pay"}]
        lines = [thread[:number] for number in (2, 3, 4)]
        pulled = [ask("thread", thread=json.dumps(line))["people"] for line in lines]
        assert pulled == users, value


def test_every_step_is_in_the_period_and_has_the_conditions(groups):
    # Dan pays on the next day.
    assert groups(start_date="2026-11-04", end_date="2026-11-04") == [
        ("laptop", [2, 1, 0]),
        ("phone", [2, 0, 0]),
        ("tablet", [1, 0, 0]),
        (None, [1, 1, 0]),
    ]
    # Ann paid on a laptop, and Bob went on with one.
    assert groups(filters='{"device": "phone"}') == [("phone", [4, 1, 0])]


def test_the_groups_that_have_no_row_are_counted_together(ask, monkeypatch):
    monkeypatch.setattr(funnel, "MOST", 1)
    answer = ask("path-funnel", events=",".join(STEPS), by="device")
    assert [one["value"] for one in answer["groups"]] == ["phone"]
    assert answer["others"] == {"groups": 3, "users": [4, 2, 1]}
    # Four people on a phone, and four who are not: too few to say anything of them.
    assert answer["compared"] == 0


def test_the_group_that_stops_where_the_others_go_on(ask, connected):
    events = [
        EventRow(
            user_id=f"{device} {number}",
            timestamp=f"2026-11-0{day} 10:00:00",
            event_name=what,
            properties=json.dumps({"device": device}),
        )
        for device, goes_on in (("phone", 5), ("laptop", 25))
        for number in range(30)
        for day, what in enumerate(STEPS, 1)
        if what != "pay" or number < goes_on
    ]
    with connected("test_funnel_apart", events) as connection:
        asked = {"events": ",".join(STEPS), "by": "device"}
        answer = ask("path-funnel", connection_id=connection, **asked)
    assert [one["users"] for one in answer["groups"]] == [[30, 30, 25], [30, 30, 5]]
    assert answer["compared"] == 2
    assert answer["apart"] == [
        {"group": "phone", "from_step": 2, "to_step": 3},
        {"group": "laptop", "from_step": 2, "to_step": 3},
    ]


def test_groups_of_the_same_size_have_the_same_order_everywhere(ask, connected):
    """Capital letters first, or not: each engine has its own order for the texts."""
    events = [
        EventRow(
            user_id=f"with {device}",
            timestamp="2026-11-03 10:00:00",
            event_name="cart",
            properties=json.dumps({"device": device}),
        )
        for device in ("tablet", "laptop", "TV")
    ]
    with connected("test_funnel_order", events) as connection:
        asked = {"events": "cart,pay", "by": "device", "connection_id": connection}
        groups = ask("path-funnel", **asked)["groups"]
    assert [one["value"] for one in groups] == ["TV", "laptop", "tablet"]


def test_an_event_with_a_comma_in_its_name_is_one_step(ask, connected):
    events = [
        EventRow(
            user_id="ann",
            timestamp=f"2026-11-0{day} 10:00:00",
            event_name=what,
            properties="{}",
        )
        for day, what in enumerate(["Signed up, with Google", "Paid"], 1)
    ]
    with connected("test_funnel_comma", events) as connection:
        asked = {"connection_id": connection, "events": r"Signed up\, with Google,Paid"}
        steps = ask("path-funnel", **asked)["data"]
    assert [(step["event"], step["users"]) for step in steps] == [
        ("Signed up, with Google", 1),
        ("Paid", 1),
    ]


def test_nobody_did_the_first_step(ask):
    answer = ask("path-funnel", events="refund,cart", by="device")
    assert [step["users"] for step in answer["data"]] == [0, 0]
    keys = ("groups", "others", "compared", "apart")
    assert [answer[key] for key in keys] == [[], None, 0, []]


def test_a_property_that_nobody_knows_is_refused(api, connection):
    asked = {"connection_id": connection, "events": "cart,pay", "by": "colour"}
    assert api.get("/api/path-funnel", params=asked).status_code == 400


SIGNED_OUT = """
    CREATE TABLE visits (
        user_id VARCHAR NULL, timestamp TIMESTAMP, event_name VARCHAR
    ) {options};
    INSERT INTO visits VALUES
        (NULL, '2026-01-06 10:00:00', 'visit'),
        (NULL, '2026-01-06 11:00:00', 'signup'),
        ('ann', '2026-01-06 12:00:00', 'visit')
"""


def test_an_event_without_a_person_is_nobody(api, ask, filled, engine):
    options = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, SIGNED_OUT.format(options=options))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    schema = {"events_table": found["events_table"], **found["suggestions"]}
    assert api.put(url, json=schema).status_code == 200
    answer = ask("path-funnel", events="visit,signup", connection_id=connection)
    assert [step["users"] for step in answer["data"]] == [1, 0]


def test_its_sql_gives_the_same_numbers(ask, run, groups):
    answer = ask("path-funnel", events=",".join(STEPS), by="device")
    rows = [
        (row[0], [int(count) for count in row[1:4]]) for row in run(answer["sql"][0])
    ]
    assert rows == groups()

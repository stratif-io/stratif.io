"""A thread: each stitch keeps a part of the people that the line above has."""

import json
import time
from collections.abc import Callable, Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

FR, US, IS, NOWHERE = "FR", "US", "IS", None
# Who, when, what, and where from when we know it. Twelve robots come in November.
STORY = [
    ("ann", "2026-10-05 10:00:00", "home", FR),
    ("ann", "2026-10-05 10:01:00", "demo", FR),
    ("ann", "2026-10-05 10:02:00", "trends", FR),
    ("bob", "2026-10-06 10:00:00", "home", FR),
    ("cat", "2026-10-07 10:00:00", "home", US),
    ("cat", "2026-10-07 10:05:00", "demo", US),
    ("dan", "2026-10-08 09:00:00", "home", NOWHERE),
    *((f"robot{n}", f"2026-11-02 08:{n:02}:00", "home", IS) for n in range(12)),
    ("bob", "2026-11-03 10:00:00", "demo", FR),
    ("bob", "2026-11-04 10:00:00", "trends", FR),
    ("eve", "2026-11-05 10:00:00", "demo", US),
    ("eve", "2026-11-05 10:01:00", "home", NOWHERE),
    ("fay", "2026-11-06 10:00:00", "home", US),
]
EVENTS = [
    EventRow(
        user_id=who,
        timestamp=when,
        event_name=what,
        properties=json.dumps({"country": country} if country else {}),
    )
    for who, when, what, country in STORY
]
OCTOBER = {"from": "2026-10-01", "to": "2026-10-31"}
NOVEMBER = {"from": "2026-11-01", "to": "2026-11-30"}
NOT_ICELAND = {"is": "country", "value": IS, "not": True}
NOT_TRENDS = {"did": "trends", "not": True}
HOME_AND_STEP = {"event": "home", "step": True}


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_thread", EVENTS) as connection:
        yield connection


@pytest.fixture(scope="module")
def reference(connected_to_duckdb) -> Iterator[str]:
    with connected_to_duckdb("test_thread_reference", EVENTS) as connection:
        yield connection


@pytest.fixture
def pull(ask) -> Callable[..., dict]:
    """The last line of a thread: ``pull({"did": "demo"}, {"returned": True})``."""

    def pull(*stitches: dict, **asked: str) -> dict:
        return ask("thread", thread=json.dumps(stitches), **asked)

    return pull


def look(line: dict, kind: str, property: str | None = None) -> list[tuple]:
    """What a line says of its people: who they are, how many, how many others."""
    [look] = [
        one
        for one in line["looks"]
        if one["kind"] == kind and one.get("property") == property
    ]
    return [(row["stitch"], row["people"], row["others"]) for row in look["rows"]]


def opens_on(line: dict) -> tuple:
    """The look that a line opens on, and the row to look at when there is one."""
    [look] = [look for look in line["looks"] if look["first"]]
    rows = [row["stitch"] for row in look["rows"] if row["stands_out"]]
    return look["kind"], look.get("property"), rows


def is_(country: str | None) -> dict:
    return {"is": "country", "value": country}


def test_it_starts_with_everybody(pull):
    line = pull()
    assert (line["people"], line["others"]) == (18, 0)
    assert look(line, "events") == [
        ({"did": "home"}, 18, None),
        ({"did": "demo"}, 4, None),
        ({"did": "trends"}, 2, None),
    ]


def test_one_property_can_be_asked_alone(pull):
    [look] = pull(look="country")["looks"]
    assert [(row["stitch"], row["people"]) for row in look["rows"]] == [
        (is_(IS), 12),
        (is_(US), 3),
        (is_(FR), 2),
        (is_(None), 1),
    ]
    assert (look["kind"], look["property"], look["first"]) == (
        "property",
        "country",
        True,
    )


def test_after_an_event_it_says_what_came_next(pull):
    line = pull({"did": "demo"})
    assert (line["people"], line["others"]) == (4, 14)
    # The others have no such moment to compare with.
    assert look(line, "next") == [
        ({"did": "trends"}, 2, None),
        ({"did": "home"}, 1, None),
        ({"stopped": True}, 1, None),
    ]


def test_those_who_did_not_go_on_are_compared_with_those_who_did(pull):
    line = pull({"did": "demo"}, NOT_TRENDS)
    assert (line["people"], line["others"]) == (2, 2)
    assert look(line, "next") == [
        ({"did": "home"}, 1, None),
        ({"stopped": True}, 1, None),
    ]
    assert look(line, "property", "country") == [(is_(US), 2, 0)]


def test_a_month_is_compared_with_the_others(pull):
    line = pull(NOVEMBER)
    # Bob came in both.
    assert (line["people"], line["others"]) == (15, 4)
    assert look(line, "property", "country") == [
        (is_(IS), 12, 0),
        (is_(US), 2, 1),
        (is_(FR), 1, 2),
    ]


def test_without_some_people_the_rest_is_compared_with_the_same_others(pull):
    line = pull(NOVEMBER, NOT_ICELAND)
    assert (line["people"], line["others"]) == (3, 4)
    assert look(line, "events") == [
        ({"did": "demo"}, 2, 2),
        ({"did": "home"}, 2, 4),
        ({"did": "trends"}, 1, 1),
    ]


def test_a_share_that_grows_because_some_people_left_is_not_compared(pull):
    line = pull(NOVEMBER, NOT_ICELAND)
    assert look(line, "property", "country") == [(is_(US), 2, None), (is_(FR), 1, None)]
    line = pull(is_(FR), {**NOVEMBER, "not": True})
    assert look(line, "time") == [(OCTOBER, 1, None)]


def test_a_month_has_other_days_and_less_of_them_than_the_rest_of_the_time(pull):
    line = pull(NOVEMBER, NOT_ICELAND)
    assert {others for *_, others in look(line, "time")} == {None}
    not_returned = {"returned": True, "not": True}
    assert look(line, "returned") == [
        (not_returned, 2, None),
        ({"returned": True}, 1, None),
    ]


def test_in_a_month_the_events_of_the_thread_are_not_said_again(pull):
    line = pull({"did": "home"}, NOVEMBER)
    assert line["people"] == 15
    # The robots and Fay did nothing else: they have no row.
    assert look(line, "events") == [
        ({"did": "demo"}, 2, 2),
        ({"did": "trends"}, 1, 1),
    ]
    [events] = [look for look in line["looks"] if look["kind"] == "events"]
    assert events["values"] == 2


def test_from_a_month_on_only_this_month_counts(pull):
    # In November, Bob never saw the home page. Before November, he did.
    assert pull(NOVEMBER, {"did": "home"})["people"] == 14
    assert pull({"did": "home"}, NOVEMBER)["people"] == 15


def test_after_a_month_not_in_another_one_looks_at_this_other_one(pull):
    # Of the four people of October, Bob came again in November, and did two things.
    not_in_november = {**NOVEMBER, "not": True}
    assert pull(OCTOBER, not_in_november)["people"] == 3
    assert pull(OCTOBER, is_(FR), not_in_november)["people"] == 1
    assert pull(OCTOBER, {**not_in_november, "event": "trends"})["people"] == 3
    assert pull(OCTOBER, {**not_in_november, "event": "home"})["people"] == 4


def test_after_not_in_another_month_the_first_one_still_counts_alone(pull):
    line = pull(OCTOBER, {**NOVEMBER, "not": True, "event": "home"})
    # Bob saw the demo in November, on a day when he came back.
    assert look(line, "events") == [
        ({"did": "home"}, 4, 14),
        ({"did": "demo"}, 2, 2),
        ({"did": "trends"}, 1, 1),
    ]
    not_returned = {"returned": True, "not": True}
    assert look(line, "returned") == [(not_returned, 4, None)]


def test_a_value_that_no_event_has_is_unknown(pull):
    # Eve has an event without a country, and another one that has it.
    assert look(pull(), "property", "country") == [
        (is_(IS), 12, None),
        (is_(US), 3, None),
        (is_(FR), 2, None),
        (is_(None), 1, None),
    ]
    assert pull(is_(None))["people"] == 1
    assert pull({**is_(None), "not": True})["people"] == 17


def test_a_value_can_be_the_one_of_an_event(pull):
    """Eve saw the demo in the US, then came home from a country that nobody knows."""
    home = {"did": "home"}
    assert pull(home, is_(US))["people"] == 3
    line = pull(home, {**is_(US), "event": "home"})
    assert (line["people"], line["others"]) == (2, 16)
    assert pull(home, {**is_(US), "event": "home", "not": True})["people"] == 16
    assert pull(home, {**is_(None), "event": "home"})["people"] == 2
    assert pull({**is_(None), "event": "trends"})["people"] == 0


def test_a_value_can_be_the_one_of_a_step(ask, connected):
    """That time, whatever the event had the next times: one of several at that moment."""
    events = [
        EventRow(
            user_id=who,
            timestamp=f"2026-10-05 {hour}:00:00",
            event_name=what,
            properties=json.dumps({"device": device} if device else {}),
        )
        for who, hour, what, device in (
            ("ann", 10, "cart", "phone"),
            ("ann", 11, "cart", "laptop"),
            ("ann", 12, "pay", "laptop"),
            ("bob", 10, "cart", "laptop"),
            ("bob", 11, "cart", "phone"),
            ("cat", 10, "cart", None),
            ("cat", 10, "cart", "phone"),
            # Another event of this moment says something else.
            ("dan", 10, "cart", None),
            ("dan", 10, "visit", "laptop"),
            ("dan", 11, "cart", "phone"),
            ("eve", 10, "pay", "phone"),
        )
    ]
    cart, pay = {"did": "cart"}, {"did": "pay"}

    def with_(device: str | None, **more: bool) -> dict:
        return {"is": "device", "value": device, "step": True, **more}

    with connected("test_thread_steps", events) as connection:

        def pull(*stitches: dict) -> tuple[int, int]:
            thread = json.dumps(stitches)
            line = ask("thread", thread=thread, connection_id=connection)
            return line["people"], line["others"]

        assert pull(cart, with_("phone")) == (2, 2)
        assert pull(cart, with_("laptop")) == (1, 3)
        assert pull(cart, with_(None)) == (1, 3)
        # Without some people, the others are still those of the step before: Eve.
        assert pull(cart, with_("phone", **{"not": True})) == (2, 1)
        assert pull(cart, with_("phone"), pay) == (1, 1)
        # The second time of each one: Ann on a laptop, Bob and Dan on a phone.
        assert pull(cart, cart, with_("laptop")) == (1, 2)


def test_people_come_back_on_another_day(pull):
    line = pull()
    returned, not_returned = {"returned": True}, {"returned": True, "not": True}
    assert look(line, "returned") == [
        (not_returned, 17, None),
        (returned, 1, None),
    ]
    assert pull(returned)["people"] == 1
    assert pull(not_returned)["people"] == 17


def test_some_have_a_single_event(pull):
    assert pull({"once": True})["people"] == 14
    assert pull({"once": True, "not": True})["people"] == 4


def test_some_come_often(pull):
    """Bob came on three days, the others on one."""
    often = [pull({"days": days})["people"] for days in (1, 2, 3, 4)]
    assert often == [18, 1, 1, 0]
    assert pull({"days": 3, "not": True})["people"] == 17
    # In November, he came on two days.
    assert pull(NOVEMBER, {"days": 3})["people"] == 0


def test_time_is_cut_at_the_ends_of_the_period(pull):
    line = pull(start_date="2026-04-06", end_date="2026-11-04")
    october = {"from": "2026-10-01", "to": "2026-10-31"}
    november = {"from": "2026-11-01", "to": "2026-11-04"}
    assert look(line, "time") == [(october, 4, None), (november, 13, None)]


def test_time_has_smaller_steps_in_a_month(pull):
    days = [stitch["from"] for stitch, *_ in look(pull(NOVEMBER), "time")]
    assert days == [
        "2026-11-02",
        "2026-11-03",
        "2026-11-04",
        "2026-11-05",
        "2026-11-06",
    ]


def test_the_period_and_the_conditions_of_the_page_come_first(pull):
    line = pull({"did": "home"}, filters=json.dumps({"country": "US"}))
    # The home page that Eve saw has no country.
    assert line["people"] == 2


def test_a_month_opens_on_what_sets_it_apart(pull):
    assert opens_on(pull(NOVEMBER)) == ("property", "country", [is_(IS)])


def test_an_event_opens_on_what_came_next(pull):
    assert opens_on(pull({"did": "demo"})) == ("next", None, [])


def test_the_others_open_on_what_they_did(pull):
    assert opens_on(pull()) == ("events", None, [])
    assert opens_on(pull(NOVEMBER, NOT_ICELAND)) == ("events", None, [])


def test_nothing_is_said_that_the_thread_already_says(pull):
    def names(*thread):
        looks = pull(*thread)["looks"]
        return [look.get("property") or look["kind"] for look in looks]

    assert names() == ["events", "country", "time", "returned"]
    assert names(is_(IS)) == ["events", "time", "returned"]
    assert names({"did": "demo"}) == ["next", "country", "time", "returned"]
    assert names({"did": "demo"}, {"stopped": True}) == ["country", "time", "returned"]
    assert names({"returned": True}) == ["events", "country", "time"]
    assert names({"days": 2}) == ["events", "country", "time"]
    assert names({"from": "2026-11-02", "to": "2026-11-02"}) == ["events", "country"]


@pytest.mark.parametrize(
    "thread",
    [
        [],
        [NOVEMBER],
        [NOVEMBER, NOT_ICELAND],
        [{"did": "demo"}],
        [{"did": "demo"}, NOT_TRENDS],
        [{"did": "home"}, NOVEMBER],
        [is_(FR), {"did": "demo"}],
        [{"returned": True}],
    ],
    ids=json.dumps,
)
def test_the_number_of_a_row_is_the_number_of_the_next_line(thread, pull):
    line = pull(*thread)
    for look in line["looks"]:
        for row in look["rows"]:
            kept = pull(*thread, row["stitch"])
            left = pull(*thread, {**row["stitch"], "not": not row["stitch"].get("not")})
            assert kept["people"] == row["people"], (look["kind"], row)
            assert left["people"] == line["people"] - row["people"], (look["kind"], row)


@pytest.mark.parametrize(
    "thread",
    [
        [],
        [NOVEMBER, NOT_ICELAND],
        [{"did": "demo"}, NOT_TRENDS],
        [{"days": 2, "not": True}],
    ],
)
def test_it_gives_the_same_answer_as_on_duckdb(thread, pull, reference):
    answer, expected = (
        pull(*thread, **where) for where in ({}, {"connection_id": reference})
    )
    assert answer.pop("sql") and expected.pop("sql")
    assert answer == expected


# ── The same people, on the other pages ──────────────────────────────────────

LOST = json.dumps([{"thread": [{"did": "demo"}, NOT_TRENDS]}])  # Cat and Eve
PAGES = {
    "users": ({}, lambda page: page["total"]),
    "raw/events": ({}, lambda page: len({row["user_id"] for row in page["data"]})),
    "pivot": (
        {"measures": "unique_users"},
        lambda page: page["data"][0]["unique_users"],
    ),
    "path-funnel": ({"events": "demo,home"}, lambda page: page["data"][0]["users"]),
    "mission-control/metric": (
        {"metric": "unique_users"},
        lambda page: page["current"],
    ),
    "analyses/habits": (
        {"unit": "day"},
        lambda page: sum(row[1] for row in page["rows"]),
    ),
    "thread": ({}, lambda page: page["people"]),
}


@pytest.mark.parametrize("page", PAGES)
def test_every_page_can_be_about_the_people_of_a_thread(page, ask):
    question, people = PAGES[page]
    everybody = people(ask(page, **question))
    lost = people(ask(page, people=LOST, **question))
    assert (everybody, lost) == ((4 if page == "path-funnel" else 18), 2)


def test_these_people_are_those_of_the_days_and_the_conditions_of_the_thread(ask):
    def names(*people: dict, **asked: str) -> list[str]:
        page = ask("users", people=json.dumps(people), **asked)
        return sorted(row["user_id"] for row in page["data"])

    assert names({**OCTOBER, "thread": [{"did": "demo"}]}) == ["ann", "cat"]
    assert names({**OCTOBER, "filters": {"country": "US"}}) == ["cat"]
    # The page has its own days: Bob came in October, and again in November.
    november = {"start_date": "2026-11-01", "end_date": "2026-11-30"}
    assert names(OCTOBER, **november) == ["bob"]


def test_these_people_can_be_at_the_end_of_two_threads(ask):
    demo = {"thread": [{"did": "demo"}]}
    page = ask("users", people=json.dumps([OCTOBER, demo]))
    # Each one has its own days: Bob came in October, and only saw the demo later.
    assert sorted(row["user_id"] for row in page["data"]) == ["ann", "bob", "cat"]


def test_the_sql_page_reads_the_events_of_these_people(api, connection):
    answer = api.post(
        "/api/query-studio/execute",
        params={"connection_id": connection, "people": LOST},
        json={"sql": "SELECT COUNT(DISTINCT user_id) FROM events"},
    ).json()
    assert answer["rows"] == [[2]]


@pytest.mark.parametrize(
    "asked",
    [
        {"thread": "not a list"},
        {"thread": '[{"did": "demo", "and": "more"}]'},
        {"thread": '[{"is": "no such property", "value": "x"}]'},
        {"thread": '[{"analysis": "luck", "count": "People", "row": "3"}]'},
        {"thread": '[{"analysis": "habits", "count": "Luck", "row": "3"}]'},
        {"thread": '[{"analysis": "habits", "count": "People", "row": "many"}]'},
        {"thread": '[{"analysis": "habits", "count": "People", "row": null}]'},
        {"thread": '[{"analysis": "delays", "count": "People", "row": "soon"}]'},
        {"thread": '[{"analysis": "lifecycle", "count": "New", "row": "in May"}]'},
        # A value of the last step, where no step is the last one.
        {"thread": '[{"is": "country", "value": "FR", "step": true}]'},
        {"thread": json.dumps([NOT_TRENDS, {**is_(FR), "step": True}])},
        {"thread": json.dumps([{"did": "home"}, NOVEMBER, {**is_(FR), "step": True}])},
        {"thread": json.dumps([{"did": "home"}, {**is_(FR), **HOME_AND_STEP}])},
        {"people": '[{"thread": [{"is": "country", "value": "FR", "step": true}]}]'},
        {"people": '[{"thread": [{"analysis": "sources", "count": "New people"}]}]'},
        {"people": '[{"from": "yesterday"}]'},
        {"people": '{"thread": []}'},
    ],
)
def test_what_is_not_a_thread_is_refused(asked, api, connection):
    response = api.get("/api/thread", params={"connection_id": connection, **asked})
    assert response.status_code == 400, response.text


TABLE = """
    CREATE TABLE events (user_id VARCHAR, timestamp TIMESTAMP, event_name VARCHAR,
        person VARCHAR, look VARCHAR, value VARCHAR, kept VARCHAR) {end};
    INSERT INTO events VALUES
        ('ann', '2026-01-05 09:00:00', 'visit', 'a', 'b', 'c', 'd'),
        ('bob', '2026-01-06 09:00:00', 'visit', 'a', 'b', 'c', 'd'),
        ('bob', '2026-01-06 09:05:00', 'buy', 'a', 'b', 'c', 'd')
"""


def test_the_names_of_the_table_and_of_its_columns_do_not_matter(api, filled, engine):
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, TABLE.format(end=end))
    # Snowflake turns the names of a table into capitals.
    stored = str.upper if engine == "snowflake" else str
    schema = {
        "user_id_field": stored("user_id"),
        "timestamp_field": stored("timestamp"),
        "event_name_field": stored("event_name"),
        "events_table": stored("events"),
        "custom_properties": [
            {"name": one, "path": stored(one), "type": "string"}
            for one in ("person", "look", "value", "kept")
        ],
    }
    saved = api.put(f"/api/connections/{connection}/schema", json=schema)
    assert saved.status_code == 200, saved.text

    asked = {"connection_id": connection}
    buyers = [{"did": "buy"}, {"is": "value", "value": "c"}]
    thread = {"thread": json.dumps(buyers), "look": "kept"}
    line = api.get("/api/thread", params={**asked, **thread})
    assert line.json()["people"] == 1
    only = {"people": json.dumps([{"thread": buyers}])}
    page = api.get("/api/users", params={**asked, **only})
    assert [row["user_id"] for row in page.json()["data"]] == ["bob"]


def test_duckdb_answers_a_long_thread_at_once(api, reference):
    """It looked for its best way through all the lines: each one doubled the time."""
    thread = json.dumps([{"did": "home"}, {"did": "demo"}] * 9)
    start = time.monotonic()
    line = api.get("/api/thread", params={"connection_id": reference, "thread": thread})
    assert line.json()["people"] == 0
    assert time.monotonic() - start < 5

"""A tool that says what its people do, one line each, and becomes a setup.

An invented library, on every engine: its readers, their loans, and the visits of people
that nobody knows yet.
"""

import pytest

from services.analytics import discovery
from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.tool import Tool

TABLES = """
    CREATE TABLE city (id INTEGER, name VARCHAR) {end};
    CREATE TABLE reader (id INTEGER, household INTEGER, city_id INTEGER,
        joined_on DATE, nickname VARCHAR) {end};
    CREATE TABLE copy (id INTEGER, reader_id INTEGER, price FLOAT) {end};
    CREATE TABLE loan (copy_id INTEGER, kind VARCHAR, start_at TIMESTAMP,
        end_at TIMESTAMP) {end};
    CREATE TABLE visit (visitor INTEGER, reader_id INTEGER, page VARCHAR, city VARCHAR,
        seen_at TIMESTAMP) {end};
    INSERT INTO city VALUES (1, 'Lyon'), (2, 'Oslo'), (3, '');
    INSERT INTO reader VALUES (1, 1, 1, '2026-01-02', ''), (2, 1, 1, '2026-01-03', ''),
        (3, 3, 2, '2026-01-04', ''), (4, 4, 3, '2026-01-04', '');
    -- Nobody has the fourth one. The reader of the fifth one is gone.
    INSERT INTO copy VALUES (10, 1, 12.5), (11, 2, 8), (12, 3, 20), (13, NULL, 5),
        (14, 99, 5);
    INSERT INTO loan VALUES
        (10, 'book', '2026-01-05 10:00:00', '2026-01-09 10:00:00'),
        (11, 'book', '2026-01-06 10:00:00', NULL),
        (12, 'film', '2026-01-07 10:00:00', '2026-01-08 10:00:00'),
        (13, 'book', '2026-01-07 10:00:00', NULL),
        (14, 'film', '2026-01-08 10:00:00', '2026-01-08 11:00:00');
    INSERT INTO visit VALUES
        (7, 1, '/new', 'Paris', '2026-01-04 09:00:00'),
        (8, NULL, '/new', 'Oslo', '2026-01-04 09:10:00'),
        (8, NULL, '/old', '', '2026-01-04 09:20:00')
"""
READERS = People(
    "reader",
    # The children read with the card of their parents.
    name="COALESCE({household}, {id})",
    says={
        "city": "{city_id>city.name}",
        "nickname": "{nickname}",
        "language": "{language}",
    },
)
LOAN = {"price": "{copy_id>copy.price}"}
ACTS = [
    Act("joined", "reader", who="id", when="joined_on"),
    Act(
        "visited",
        "visit",
        who="reader_id",
        when="seen_at",
        says={"page": "{page}", "city": "{city}"},
        or_else=["visitor {visitor}"],
    ),
    Act(
        "borrowed a book",
        "loan",
        who="copy_id>copy.reader_id",
        when="start_at",
        only="{kind} = 'book' AND {lost} IS NULL",
        says=LOAN,
    ),
    Act("gave back", "loan", who="copy_id>copy.reader_id", when="end_at", says=LOAN),
    Act(
        "borrowed a map", "loan", "copy_id>copy.reader_id", "start_at", "{kind} = 'map'"
    ),
    # Two parts of the program that this library does not have.
    Act("paid a fine", "fine", who="reader_id", when="paid_at"),
    Act("booked", "loan", who="copy_id>copy.reader_id", when="booked_at"),
]
LIBRARY = Tool(
    name="Library",
    needs={"reader": {"household"}, "loan": {"copy_id"}},
    find=lambda tables, ask: write_setup(
        tables, ask, READERS, ACTS, numbers=["price"], filters=["city", "language"]
    ),
)


@pytest.fixture(scope="module")
def library(filled, engine) -> str:
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    tables = TABLES.format(end=end)
    if engine == "clickhouse":
        tables = tables.replace("reader_id INTEGER", "reader_id Nullable(INTEGER)")
        tables = tables.replace("end_at TIMESTAMP", "end_at Nullable(TIMESTAMP)")
    return filled(engine, tables)


@pytest.fixture
def search(api, library, monkeypatch):
    monkeypatch.setattr(discovery, "TOOLS", [LIBRARY])

    def search(**answers: list[str]) -> dict:
        url = f"/api/connections/{library}/discover"
        found = api.post(url, json={"answers": answers})
        assert found.status_code == 200, found.text
        return found.json()

    return search


@pytest.fixture
def pivot(api, library, search):
    """Saves what was found, then counts: ``pivot("event_name", "sum:price")``."""
    settings = search()["settings"]
    saved = api.put(f"/api/connections/{library}/schema", json=settings)
    assert saved.status_code == 200, saved.text

    def pivot(by: str, measure: str = "count_events") -> dict:
        asked = {"connection_id": library, "row_dimensions": by, "measures": measure}
        rows = api.get("/api/pivot", params=asked)
        assert rows.status_code == 200, rows.text
        column = measure.replace(":", "_")
        return {row[by]: row[column] for row in rows.json()["data"]}

    return pivot


def test_each_line_is_an_action(search):
    found = search()
    assert found["tool"] == "Library"
    assert {one["name"]: one["events"] for one in found["preview"]["actions"]} == {
        "joined": 4,
        "visited": 3,
        "borrowed a book": 2,
        "gave back": 2,
    }


def test_people_are_counted_as_the_tool_says(search):
    """Two readers are one household. Somebody that nobody knows is a person too."""
    people = {one["name"]: one["people"] for one in search()["preview"]["actions"]}
    assert people == {"joined": 3, "visited": 2, "borrowed a book": 1, "gave back": 2}


def test_what_does_not_count_can_be_left_out(search):
    """What nobody does is not in the question."""
    found = search(counted=["joined"])
    assert [one["name"] for one in found["preview"]["actions"]] == ["joined"]
    [question] = [one for one in found["questions"] if one["id"] == "counted"]
    assert [(one["label"], one["detail"]) for one in question["options"]] == [
        ("joined", "4"),
        ("visited", "3"),
        ("borrowed a book", "2"),
        ("gave back", "3"),
    ]


def test_what_nobody_has_is_not_a_property(search):
    """A column that is empty everywhere, or that this library does not have."""
    settings = search()["settings"]
    found = {one["name"]: one["type"] for one in settings["custom_properties"]}
    assert found == {"page": "string", "city": "string", "price": "number"}


def test_what_an_action_says_completes_what_is_known_of_the_person(pivot):
    """A reader of Lyon is in Paris that day. Nobody knows the other visitor."""
    assert pivot("city") == {"Lyon": 6, "Oslo": 3, None: 2}


def test_the_pages_read_it(pivot):
    assert pivot("page") == {"/new": 2, "/old": 1, None: 8}
    assert pivot("event_name", "sum:price") == {
        "borrowed a book": 20.5,
        "gave back": 32.5,
        "joined": None,
        "visited": None,
    }

"""Every analysis there is, on every engine. A new one needs nothing here."""

import json
from collections.abc import Iterator
from datetime import datetime, timedelta

import pytest

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.words import Choice, Event, Property, Word
from services.analytics.tests.engines.analyses.conftest import EVENTS, PERIOD, event


def _visitor(n: int) -> list[tuple[str, datetime, str, str | None]]:
    """Half of them see the demo, and most of these then sign up, sooner or later."""
    who, source = f"visitor{n}", ("google", "newsletter", None)[n % 3]
    start = datetime(2026, 1, 8 + n % 5, 10)
    days = [0, *([7] if n % 4 == 0 else []), *([14] if n % 6 == 0 else [])]
    did = [(who, start + timedelta(days=day), "visit", source) for day in days]
    if n < 20:
        did.append((who, start + timedelta(minutes=5), "demo", None))
    if n < 16 or n in (30, 31):
        did.append((who, start + timedelta(minutes=5 + 3**n % 9999), "sign up", None))
    return did


CROWD = [event(*one) for n in range(40) for one in _visitor(n)]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_every_analysis", EVENTS + CROWD) as connection:
        yield connection


@pytest.fixture(scope="module")
def reference(connected_to_duckdb) -> Iterator[str]:
    with connected_to_duckdb("test_reference", EVENTS + CROWD) as connection:
        yield connection


def value_of(word: Word) -> str:
    match word:
        case Event(any=str()):
            return "visit"
        case Event(step=step):
            return "demo" if step == "first" else "sign up"
        case Property():
            return "utm_source"
        case Choice(options=(first, *_)):
            return first
    return "week"


def words_of(id: str) -> dict[str, str]:
    return {name: value_of(word) for name, word in ANALYSES[id].words.items()}


def agrees(kind: str, number: float, people: int) -> bool:
    """A column counts the people behind it. An average day only has some of them."""
    if kind == "average":
        return 0 < number <= people or number == people == 0
    return number == people


@pytest.mark.parametrize("id", ANALYSES)
def test_it_gives_the_same_answer_as_on_duckdb(id, analyse, reference):
    words = words_of(id)
    answer, expected = (
        analyse(id, **words, **where) for where in ({}, {"connection_id": reference})
    )
    assert answer.pop("sql") and expected.pop("sql")
    assert answer == expected
    assert [len(row) for row in answer["rows"]] == [
        len(answer["columns"]) for _ in answer["rows"]
    ]


@pytest.mark.parametrize("id", ANALYSES)
def test_a_thread_finds_the_people_behind_each_of_its_numbers(id, analyse, follow):
    words = words_of(id)
    answer = analyse(id, **words)
    unit = words.pop("unit", "day")
    names = [column["name"] for column in answer["columns"]]
    kinds = {column["name"]: column["kind"] for column in answer["columns"]}
    question = {"analysis": id, "words": words, "unit": unit}
    counted = [
        (row[0], name, abs(row[names.index(name)]), follow(behind)["people"])
        for row in answer["rows"][:12]
        for name in ANALYSES[id].people
        if row[names.index(name)] is not None
        for behind in [{**question, "row": row[0], "count": name}]
    ]
    assert [one for one in counted if not agrees(kinds[one[1]], *one[2:])] == []
    assert any(people for *_, people in counted)


@pytest.mark.parametrize("id", ANALYSES)
def test_the_other_pages_can_be_about_these_people(id, analyse, ask):
    words = words_of(id)
    unit = words.pop("unit", "day")
    answer = analyse(id, **words, unit=unit)
    [(name, _), *_] = ANALYSES[id].people.items()
    at = [column["name"] for column in answer["columns"]].index(name)
    row = max(answer["rows"], key=lambda row: row[at])
    kind = answer["columns"][at]["kind"]
    behind = {
        "analysis": id,
        "words": words,
        "unit": unit,
        "row": row[0],
        "count": name,
    }
    who = {
        **{"from": PERIOD["start_date"], "to": PERIOD["end_date"]},
        "thread": [behind],
    }
    total = ask("users", people=json.dumps([who]))["total"]
    assert row[at] > 0 and agrees(kind, row[at], total)


def test_a_question_can_have_its_own_conditions(analyse, follow):
    """A page can count a single event, that the thread then does not keep to."""
    demos = {"event_name": "demo"}
    answer = analyse("lifecycle", unit="week", filters=json.dumps(demos))
    behind = {"analysis": "lifecycle", "unit": "week", "count": "New"}
    new = {
        row[0]: follow({**behind, "filters": demos, "row": row[0]})["people"]
        for row in answer["rows"]
    }
    assert new == {row[0]: row[3] for row in answer["rows"]}
    assert sum(new.values()) == 20


def test_the_others_are_those_who_are_not_behind_the_number(analyse, follow):
    week = analyse("lifecycle", unit="week")["rows"][1][0]
    behind = {"analysis": "lifecycle", "unit": "week", "count": "New", "row": week}
    others, demo = {**behind, "not": True}, {"did": "demo"}
    theirs, rest = follow(behind), follow(others)
    assert 0 < theirs["people"] == rest["others"]
    assert 0 < theirs["others"] == rest["people"]
    # The same in the middle of a thread.
    saw = [follow(who, demo)["people"] for who in (behind, others)]
    assert min(saw) > 0 and sum(saw) == follow(demo)["people"]

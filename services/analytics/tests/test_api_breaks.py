"""The search of what goes wrong reads months of events: its answer is kept."""

import asyncio
from time import sleep
from unittest.mock import Mock

import pytest
from starlette.types import Message

from services.analytics.api import breaks
from services.analytics.main import app
from services.analytics.services import query_cache

NOTHING = {"breaks": [], "better": None}
FALL = {
    "kind": "people",
    "group": {"country": "FR"},
    "people": 24,
    "from": "2024-01-08",
    "to": "2024-01-14",
    "weeks": [],
    "sql": "SELECT 1",
}
FOUND = {"breaks": [FALL], "better": FALL | {"kind": "step"}}


def test_the_same_question_is_searched_once(client, monkeypatch):
    searched = []

    def find_nothing(_db, end, filters, _is_wanted):
        searched.append((end, filters))
        return NOTHING, True

    monkeypatch.setattr(breaks, "find_breaks", find_nothing)
    for asked in ({}, {}, {"end_date": "2024-01-16"}, {"filters": '{"country": "FR"}'}):
        assert client.get("/api/breaks", params=asked).json() == NOTHING
    assert searched == [(None, {}), ("2024-01-16", {}), (None, {"country": "FR"})]


def test_people_who_were_picked_have_no_break_of_their_own(client, monkeypatch):
    """They were picked because they no longer come: they would be told again."""
    monkeypatch.setattr(breaks, "find_breaks", lambda *_: (FOUND, True))
    day = {"end_date": "2024-01-15"}
    assert client.get("/api/breaks", params=day).json() == FOUND
    picked = {"people": '[{"thread": [{"did": "signup", "not": true}]}]'}
    assert client.get("/api/breaks", params=day | picked).json() == NOTHING


def test_it_ends_when_the_page_has_left(client, monkeypatch):
    """Somebody looks at another page, then comes back: here is the answer."""

    def find_for_a_while(_db, _end, _filters, is_wanted):
        sleep(0.2)  # they leave after 0.1 seconds
        return (FOUND, True) if is_wanted() else (NOTHING, False)

    monkeypatch.setattr(breaks, "find_breaks", find_for_a_while)
    asyncio.run(_ask_and_leave("end_date=2024-01-14"))
    monkeypatch.setattr(breaks, "find_breaks", lambda *_: (NOTHING, True))
    again = client.get("/api/breaks", params={"end_date": "2024-01-14"})
    assert again.json() == FOUND


def test_it_stops_when_the_page_asks_something_else(client, monkeypatch):
    """The warehouse has one search at a time, and not all those of a period to choose."""

    def find_until_nobody_wants_it(_db, end, _filters, is_wanted):
        while end == "2024-01-13" and is_wanted():
            sleep(0.01)
        return NOTHING, end != "2024-01-13"

    async def ask_twice() -> None:
        first = asyncio.create_task(_ask_and_leave("end_date=2024-01-13"))
        await asyncio.sleep(0.15)
        await _ask_and_leave("end_date=2024-01-12")
        await first

    monkeypatch.setattr(breaks, "find_breaks", find_until_nobody_wants_it)
    asyncio.run(asyncio.wait_for(ask_twice(), timeout=5))
    # What it had found so far is not the answer: the next one searches again.
    monkeypatch.setattr(breaks, "find_breaks", lambda *_: (FOUND, True))
    again = client.get("/api/breaks", params={"end_date": "2024-01-13"})
    assert again.json() == FOUND


def test_two_pages_can_wait_at_the_same_time(client, monkeypatch):
    def find_during_another_search(_db, end, _filters, is_wanted):
        if end == "2024-01-08":
            client.get("/api/breaks", params={"end_date": "2024-01-07"})
        return (FOUND, True) if is_wanted() else (NOTHING, False)

    monkeypatch.setattr(breaks, "find_breaks", find_during_another_search)
    first = client.get("/api/breaks", params={"end_date": "2024-01-08"})
    assert first.json() == FOUND


@pytest.mark.parametrize(("is_all", "hours"), [(True, 6), (False, 1 / 12)])
def test_it_searches_again_sooner_when_it_had_no_time_to_end(
    client, monkeypatch, is_all, hours
):
    monkeypatch.setattr(breaks, "find_breaks", lambda *_: (NOTHING, is_all))
    kept = Mock(wraps=query_cache.set)
    monkeypatch.setattr(query_cache, "set", kept)
    client.get("/api/breaks", params={"end_date": f"2024-01-1{int(is_all)}"})
    assert kept.call_args.kwargs == {"ttl": hours * 60 * 60}


def test_it_forgets_what_it_read_before_the_setup_changed(client, monkeypatch):
    """Somebody sees a wrong name, and corrects it while the search goes on."""
    answers = iter([(FOUND, True), (NOTHING, True)])

    def find_while_it_changes(db, *_):
        query_cache.invalidate(db.connection_id)
        return next(answers)

    monkeypatch.setattr(breaks, "find_breaks", find_while_it_changes)
    day = {"end_date": "2024-01-09"}
    assert client.get("/api/breaks", params=day).json() == FOUND
    assert client.get("/api/breaks", params=day).json() == NOTHING


async def _ask_and_leave(words: str) -> None:
    """A browser that closes the page before the answer, seen from the server."""
    says = iter([{"type": "http.request"}, {"type": "http.disconnect"}])

    async def receive() -> Message:
        await asyncio.sleep(0.05)
        return next(says)

    async def send(_: Message) -> None: ...

    asked = {
        "type": "http",
        "method": "GET",
        "path": "/api/breaks",
        "query_string": words.encode(),
        "headers": [],
        "client": ("127.0.0.1", 1),
    }
    await app(asked, receive, send)

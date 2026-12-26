"""Six people in January, for every analysis."""

import json
from collections.abc import Callable, Iterator
from datetime import datetime

import pytest

from services.analytics.tests.engines.dataset import EventRow

# Who, when, what, and where from when we know it. January 5 is a Monday.
STORY = [
    ("fay", "2025-12-16 10:00:00", "visit", "google"),
    ("cleo", "2026-01-05 09:00:00", "visit", "google"),
    ("ann", "2026-01-05 10:00:00", "visit", "newsletter"),
    ("ann", "2026-01-05 10:05:00", "sign up", None),
    ("bob", "2026-01-06 10:00:00", "visit", "google"),
    ("ann", "2026-01-06 10:00:00", "visit", None),
    ("ann", "2026-01-07 10:00:00", "buy", None),
    ("fay", "2026-01-12 10:00:00", "visit", "google"),
    ("ann", "2026-01-13 10:00:00", "visit", "google"),
    ("dan", "2026-01-14 09:00:00", "visit", None),
    ("eve", "2026-01-19 10:00:00", "visit", "newsletter"),
    ("eve", "2026-01-19 10:30:00", "sign up", None),
    ("bob", "2026-01-20 10:00:00", "visit", "newsletter"),
    ("bob", "2026-01-20 10:00:30", "sign up", None),
    ("ann", "2026-01-20 10:00:00", "visit", None),
    ("eve", "2026-01-21 12:30:00", "buy", None),
]


def event(who: str, when: str | datetime, what: str, source: str | None) -> EventRow:
    return EventRow(
        user_id=who,
        timestamp=str(when),
        event_name=what,
        properties=json.dumps({"utm_source": source} if source else {}),
    )


EVENTS = [event(*one) for one in STORY]
PERIOD = {"start_date": "2026-01-05", "end_date": "2026-01-25"}


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_story", EVENTS) as connection:
        yield connection


@pytest.fixture(scope="module")
def reference(connected_to_duckdb) -> Iterator[str]:
    with connected_to_duckdb("test_reference", EVENTS) as connection:
        yield connection


@pytest.fixture
def analyse(ask) -> Callable[..., dict]:
    """The answer of an analysis about January: ``analyse("habits", event="buy")``."""

    def analyse(name: str, **asked: str) -> dict:
        return ask(f"analyses/{name}", **{**PERIOD, **asked})

    return analyse


@pytest.fixture
def follow(ask) -> Callable[..., dict]:
    """The last line of a thread in January: ``follow({"did": "buy"})``."""

    def follow(*stitches: dict, **asked: str) -> dict:
        return ask("thread", **{**PERIOD, "thread": json.dumps(stitches), **asked})

    return follow

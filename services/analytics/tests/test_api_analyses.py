"""What the interface, or a program, can ask to the analyses."""

import re
from datetime import date, timedelta
from unittest.mock import patch

import duckdb
import pytest

from services.analytics.analyses import ANALYSES
from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.api_over import api_over


@pytest.mark.parametrize("id", ANALYSES)
def test_every_word_of_a_question_is_described(id):
    in_braces = re.findall(r"{(\w+)}", ANALYSES[id].question)
    assert sorted(in_braces) == sorted(ANALYSES[id].words)
    for people in ANALYSES[id].people.values():
        assert {*re.findall(r"{(\w+)}", people.are)} <= {*ANALYSES[id].words, "row"}


def test_the_list_says_what_can_be_asked(client):
    habits = next(
        one for one in client.get("/api/analyses").json() if one["id"] == "habits"
    )
    assert [habits["section"], habits["name"], habits["counts"]] == [
        "Retention",
        "Habits",
        "people",
    ]
    assert habits["words"]["event"] == {
        "kind": "event",
        "any": "anything",
        "step": "last",
    }
    assert habits["people"] == {"People": "did {event} during {row} different {unit}s"}


@pytest.mark.parametrize(
    ("asked", "status", "detail"),
    [
        ("happiness", 404, "There is no analysis named 'happiness'"),
        ("habits?evnt=Home", 400, "This question has no word 'evnt'"),
        ("signals", 400, "This question needs its word 'event'"),
        ("hours?day=Someday", 400, "The word 'day' cannot be 'Someday'"),
        ("habits?unit=hour", 400, "A unit is day, week, month, quarter or year"),
        ("habits?start_date=tomorrow", 400, None),
    ],
)
def test_a_question_that_makes_no_sense_gets_no_answer(client, asked, status, detail):
    """A wrong number that looks right is worse than an error."""
    response = client.get(f"/api/analyses/{asked}")
    assert response.status_code == status
    assert detail in (None, response.json()["detail"])


def test_another_day_of_the_clock_does_not_ask_the_warehouse_again(client):
    """It can take a minute, or send a bill."""
    execute = AnalyticsDatabase.execute
    with patch.object(AnalyticsDatabase, "execute", autospec=True) as asked:
        asked.side_effect = execute
        week, sunday = (
            client.get(f"/api/analyses/hours{day}").json()
            for day in ("", "?day=Sunday")
        )
    assert asked.call_count == 1
    assert (sunday["rows"], sunday["sql"]) == (week["rows"], week["sql"])
    assert sunday["title"] != week["title"]


def _seen(days_ago: int) -> date:
    return date.today() - timedelta(days=days_ago)


def test_nobody_is_gone_from_a_day_that_is_not_over():
    conn = duckdb.connect(":memory:")
    conn.execute(
        "CREATE TABLE events (user_id TEXT, timestamp TIMESTAMP, event_name TEXT)"
    )
    conn.execute(
        "INSERT INTO events VALUES ('ann', ?, 'Home'), ('ann', ?, 'Home')",
        [_seen(3), _seen(1)],
    )
    db = AnalyticsDatabase(conn=conn, backend=DuckDBBackend(), events_cte=None)
    with api_over(db) as client:
        asked = {"start_date": str(_seen(3)), "end_date": str(_seen(0))}
        answer = client.get("/api/analyses/lifecycle", params=asked).json()
    assert answer["rows"] == [
        [str(_seen(3)), 0, 0, 1, 0],
        [str(_seen(2)), 0, 0, 0, -1],
        [str(_seen(1)), 0, 1, 0, 0],
        [str(_seen(0)), 0, 0, 0, None],
    ]

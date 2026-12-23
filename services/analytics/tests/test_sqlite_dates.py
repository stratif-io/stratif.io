"""SQLite keeps the dates as texts: however they are written, a page says the same."""

import re
import sqlite3
from collections.abc import Callable

import pytest

from services.analytics.backends.sqlite import SQLiteBackend
from services.analytics.services.connection_executor import AnalyticsDatabase
from services.analytics.tests.api_over import api_over

# Each time they come, people look at 9 and buy at 11.
DAYS = {
    "ann": ["2024-01-13", "2024-01-14", "2024-01-15", "2024-01-16"],
    "bob": ["2024-01-15"],
    "cat": ["2023-11-01", "2024-01-15"],
    "dan": ["2024-01-13"],
}
EVENTS = [
    (person, f"{day} {time}", event)
    for person, days in DAYS.items()
    for day in days
    for time, event in (("09:00:00", "view"), ("11:00:00", "buy"))
]
METRICS = [
    "total_events",
    "unique_users",
    "total_sessions",
    "avg_session_duration_sec",
    "avg_events_per_session",
    "new_users",
    "returning_users",
    "resurrected_users",
    "churned_users",
    "retention_rate",
    "wau",
    "avg_active_days",
    "power_users",
    "dau_mau_ratio",
]
PAGES: dict[str, dict] = {
    "events/top": {},
    "raw/events": {},
    "users": {},
    "pivot": {"measures": "count_events"},
    "conversion": {"entry_event": "view", "goal_event": "buy"},
    "raw/sessions": {},
    "sessions/summary": {},
    "path-analysis": {},
    "path-funnel": {"events": "view,buy"},
    "retention": {},
}


@pytest.fixture
def ask() -> Callable[[str, dict], list[str]]:
    """The answers of a page over dates with a space, then over dates with a T."""

    def answer(separator: str, page: str, question: dict) -> str:
        conn = sqlite3.connect(":memory:", check_same_thread=False)
        conn.execute("CREATE TABLE events (user_id, timestamp, event_name, properties)")
        conn.executemany(
            "INSERT INTO events VALUES (?, ?, ?, '{}')",
            [(who, when.replace(" ", separator), what) for who, when, what in EVENTS],
        )
        db = AnalyticsDatabase(
            conn,
            SQLiteBackend(),
            events_cte=None,
            power_user_threshold_days=2,
            connection_id=f"dates with {separator!r}",
        )
        with api_over(db) as client:
            response = client.get(f"/api/{page}", params=question)
        assert response.status_code == 200, response.text
        return re.sub(r"(\d\d)T(\d\d:)", r"\1 \2", response.text)

    return lambda page, question: [answer(mark, page, question) for mark in " T"]


PERIOD = pytest.mark.parametrize(
    "period",
    [
        {"start_date": "2024-01-14", "end_date": "2024-01-15"},
        {"start_date": "2024-01-14T10:00:00", "end_date": "2024-01-15T12:00:00"},
    ],
    ids=["days", "hours"],
)


@PERIOD
@pytest.mark.parametrize("page", PAGES)
def test_a_page(ask, page, period):
    with_a_space, with_a_t = ask(page, {**PAGES[page], **period})
    assert with_a_t == with_a_space


@PERIOD
@pytest.mark.parametrize("metric", METRICS)
@pytest.mark.parametrize("page", ["mission-control/metric", "mission-control/trend"])
def test_a_figure_of_mission_control(ask, page, metric, period):
    with_a_space, with_a_t = ask(page, {"metric": metric, **period})
    assert with_a_t == with_a_space

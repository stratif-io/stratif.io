"""Integration tests for /api/retention endpoint."""

import re
from contextlib import AbstractContextManager
from datetime import date, timedelta

import duckdb
import pytest
from starlette.testclient import TestClient

from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.main import app
from services.analytics.services.connection_executor import (
    AnalyticsDatabase,
)
from services.analytics.tests.api_over import api_over


def _make_db_with_pre_existing_users() -> AnalyticsDatabase:
    """DB where some users had their first event BEFORE the queried date range.

    user-old: first event 2023-12-01 (before range), also active in Jan 2024 —
              should NOT appear in Jan 2024 cohorts.
    user-new: first event 2024-01-05 (within range) — SHOULD appear in Jan 2024 cohort.
    user-retained: first event 2024-01-10 (within range), returns Jan 11 —
                   SHOULD appear with Day 1 retention.
    """
    conn = duckdb.connect(":memory:")
    conn.execute("""
        CREATE TABLE events (
            user_id VARCHAR,
            timestamp TIMESTAMP,
            event_name VARCHAR,
            properties VARCHAR
        )
    """)
    conn.execute("""
        INSERT INTO events VALUES
            -- user-old: pre-existing, first event before range
            ('user-old', '2023-12-01 10:00:00', 'Home', '{}'),
            ('user-old', '2024-01-03 10:00:00', 'Home', '{}'),
            ('user-old', '2024-01-20 10:00:00', 'Home', '{}'),
            -- user-new: truly new in range
            ('user-new', '2024-01-05 09:00:00', 'Home', '{}'),
            -- user-retained: new in range, comes back next day
            ('user-retained', '2024-01-10 08:00:00', 'Home', '{}'),
            ('user-retained', '2024-01-11 08:00:00', 'Home', '{}')
    """)
    return AnalyticsDatabase(conn=conn, backend=DuckDBBackend(), events_cte=None)


@pytest.fixture()
def client_pre_existing():
    """TestClient seeded with pre-existing-user scenario."""
    with api_over(_make_db_with_pre_existing_users()) as client:
        yield client


class TestRetentionEndpoint:
    def test_happy_path_returns_200(self, client):
        response = client.get(
            "/api/retention",
            params={
                "start_date": "2024-01-01",
                "end_date": "2024-01-31",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert "data" in body

    def test_a_person_has_a_line_for_each_unit_and_not_for_each_day(self, client):
        """Somebody who comes every day is thirty lines to join, for a single month."""
        answer = client.get("/api/retention", params={"granularity": "month"})
        units = re.findall(r"DATE_TRUNC\('(\w+)'", answer.json()["sql"])
        assert units == ["month", "month"]

    def test_invalid_date_returns_400(self, client):
        response = client.get(
            "/api/retention",
            params={
                "start_date": "baddate",
                "end_date": "2024-01-31",
            },
        )
        assert response.status_code == 400

    def test_excludes_users_whose_first_event_predates_range(self, client_pre_existing):
        """user-old had their first event in Dec 2023 — must NOT appear in Jan 2024 cohorts."""
        response = client_pre_existing.get(
            "/api/retention",
            params={"start_date": "2024-01-01", "end_date": "2024-01-31"},
        )
        assert response.status_code == 200
        data = response.json()["data"]

        # All cohort sizes combined should only count user-new and user-retained (2 users)
        total_users_in_cohorts = sum(row["cohort_size"] for row in data)
        assert total_users_in_cohorts == 2, (
            f"Expected 2 new users in cohorts, got {total_users_in_cohorts}. "
            "user-old had their first event before the date range and must be excluded."
        )

    def test_includes_truly_new_users(self, client_pre_existing):
        """user-new and user-retained, whose first events are within range, must appear."""
        response = client_pre_existing.get(
            "/api/retention",
            params={"start_date": "2024-01-01", "end_date": "2024-01-31"},
        )
        assert response.status_code == 200
        data = response.json()["data"]
        assert len(data) > 0, "Expected at least one cohort with new users"

    def test_day1_retention_for_returning_user(self, client_pre_existing):
        """user-retained returned on Day 1 — their cohort must show Day 1 > 0%."""
        response = client_pre_existing.get(
            "/api/retention",
            params={
                "start_date": "2024-01-01",
                "end_date": "2024-01-31",
                "granularity": "day",
            },
        )
        assert response.status_code == 200
        [cohort] = [
            row for row in response.json()["data"] if row["cohort_date"] == "2024-01-10"
        ]
        assert cohort["retention_series"][1] == 100.0


def _api_with(events: list[tuple]) -> AbstractContextManager[TestClient]:
    """The API on top of these events, each one a person and a time."""
    conn = duckdb.connect(":memory:")
    conn.execute(
        "CREATE TABLE events (user_id VARCHAR, timestamp TIMESTAMP, event_name VARCHAR)"
    )
    conn.executemany("INSERT INTO events VALUES (?, ?, 'Home')", events)
    backend = DuckDBBackend()
    return api_over(AnalyticsDatabase(conn=conn, backend=backend, events_cte=None))


class TestUnitsThatAreNotOver:
    def test_today_is_not_over(self):
        today = date.today()
        yesterday = today - timedelta(days=1)
        with _api_with([("a", yesterday), ("a", today), ("b", today)]) as api:
            cohorts = api.get("/api/retention").json()["data"]
        assert cohorts == [
            {
                "cohort_date": str(today),
                "cohort_size": 1,
                "people_series": [None] * 91,
                "retention_series": [None] * 91,
            },
            {
                "cohort_date": str(yesterday),
                "cohort_size": 1,
                "people_series": [1] + [None] * 90,
                "retention_series": [100.0] + [None] * 90,
            },
        ]

    @pytest.mark.parametrize("filters", ["{}", '{"user_id": "a"}'])
    def test_nothing_is_known_after_the_last_event_of_the_warehouse(self, filters):
        events = [("a", "2024-01-01"), ("a", "2024-01-02"), ("b", "2024-01-03")]
        with _api_with(events) as api:
            answer = api.get("/api/retention", params={"filters": filters}).json()
        first_cohort = answer["data"][-1]
        assert first_cohort["retention_series"] == [100.0, 100.0, 0.0] + [None] * 88


def test_an_event_without_a_person_makes_no_cohort():
    with _api_with([(None, "2024-01-01"), ("a", "2024-01-02")]) as api:
        cohorts = api.get("/api/retention").json()["data"]
    assert [cohort["cohort_date"] for cohort in cohorts] == ["2024-01-02"]


# ---------------------------------------------------------------------------
# ClickHouse dialect — date param format
# ---------------------------------------------------------------------------


class _FakeClickHouseDB:
    """Minimal AnalyticsDatabase stand-in that records execute() params."""

    def __init__(self):
        self.all_params: list = []

    def get_dialect(self) -> str:
        return "clickhouse"

    def execute(self, query: str, params: list | None) -> list[tuple]:
        if params:
            self.all_params.extend(params)
        return []

    def build_filter_clauses(self, filters: dict) -> tuple[list[str], list]:
        return [], []


@pytest.fixture()
def client_clickhouse_fake(monkeypatch):
    """TestClient wired to a fake ClickHouse db that records params."""
    from services.analytics.services import get_analytics_db

    fake_db = _FakeClickHouseDB()

    async def override_db():
        yield fake_db

    app.dependency_overrides[get_analytics_db] = override_db

    with TestClient(app) as c:
        yield c, fake_db

    app.dependency_overrides.clear()


def _make_db_with_country_filter() -> AnalyticsDatabase:
    """DB with a country column so filter_params are non-empty.

    This is necessary to reproduce the params-order bug:
    params = filter_params + filter_params + date_params  ← wrong
    The SQL CTE order is first_seen(filter) → signups(date) → user_activity(filter),
    so 'UK' (a filter value) would land in the date slot and DuckDB raises:
    ConversionException: invalid date field format: "UK".
    """
    conn = duckdb.connect(":memory:")
    conn.execute("""
        CREATE TABLE events (
            user_id VARCHAR,
            timestamp TIMESTAMP,
            event_name VARCHAR,
            properties VARCHAR,
            country VARCHAR
        )
    """)
    conn.execute("""
        INSERT INTO events VALUES
            ('user-uk-1', '2024-01-05 09:00:00', 'Home', '{}', 'UK'),
            ('user-uk-2', '2024-01-10 08:00:00', 'Home', '{}', 'UK'),
            ('user-uk-2', '2024-01-11 08:00:00', 'Home', '{}', 'UK'),
            ('user-us',   '2024-01-03 10:00:00', 'Home', '{}', 'US')
    """)
    return AnalyticsDatabase(
        conn=conn,
        backend=DuckDBBackend(),
        events_cte=None,
        filter_exprs={"country": "country"},
    )


@pytest.fixture()
def client_country_filter():
    with api_over(_make_db_with_country_filter()) as client:
        yield client


class TestFilterParamsOrder:
    def test_dimension_filter_with_date_range_returns_matching_users(
        self, client_country_filter
    ):
        """A country filter must not corrupt the date params and vice versa.

        Root cause: params = filter_params + filter_params + date_params (wrong)
        The SQL CTE order is first_seen(filter) → signups(date) → user_activity(filter),
        so 'UK' lands in the date slot → signups WHERE first_seen >= 'UK' returns 0 rows.
        Correct order: filter_params + date_params + filter_params.
        """
        response = client_country_filter.get(
            "/api/retention",
            params={
                "start_date": "2024-01-01",
                "end_date": "2024-01-31",
                "filters": '{"country": "UK"}',
            },
        )
        assert response.status_code == 200
        data = response.json()["data"]
        # There are 2 UK users with first events in Jan 2024 — at least one cohort must appear
        assert len(data) > 0, (
            "Expected UK users to appear in retention cohorts but got 0 cohorts. "
            "Likely params order bug: filter value 'UK' landing in date param slots "
            "causes signups CTE to return 0 rows."
        )


class TestClickHouseDateParams:
    def test_date_range_params_are_date_only_strings(self, client_clickhouse_fake):
        """Retention for ClickHouse must pass '2025-01-01' not '2025-01-01 00:00:00'.

        toStartOfDay(DateTime64) returns Date in ClickHouse 24.x.
        Comparing Date >= '2025-01-01 00:00:00' raises CODE 53 TYPE_MISMATCH.
        Date-only strings ('2025-01-01') work for both Date and DateTime columns.
        """
        client, fake_db = client_clickhouse_fake
        response = client.get(
            "/api/retention",
            params={"start_date": "2025-01-01", "end_date": "2025-01-31"},
        )
        assert response.status_code == 200

        # The date-range params must NOT contain time info (space + HH:MM:SS)
        for p in fake_db.all_params:
            if isinstance(p, str) and ("2025-01-01" in p or "2025-01-31" in p):
                assert " " not in p, (
                    f"ClickHouse date param must be date-only, got: {p!r}. "
                    "toStartOfDay(DateTime64) returns Date in ClickHouse 24.x; "
                    "datetime strings cause TYPE_MISMATCH (code 53)."
                )

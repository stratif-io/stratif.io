"""Every engine gives the same answers as the files in golden/.

After a deliberate change, rewrite them from DuckDB and review the diff:

    uv run pytest services/analytics/tests/engines/test_golden.py --generate-golden
"""

import json
from pathlib import Path

import pytest

from services.analytics.tests.engines.normalizer import normalize

GOLDEN = Path(__file__).parent / "golden"
PERIOD = {"start_date": "2023-01-01", "end_date": "2024-12-31"}

CASES: dict[str, tuple[str, dict]] = {
    "events": ("events", {}),
    "events_top": ("events/top", {"limit": 10}),
    "trend_daily": (
        "mission-control/trend",
        {**PERIOD, "metric": "total_events", "granularity": "day"},
    ),
    "trend_weekly": (
        "mission-control/trend",
        {**PERIOD, "metric": "total_events", "granularity": "week"},
    ),
    "trend_monthly": (
        "mission-control/trend",
        {**PERIOD, "metric": "total_events", "granularity": "month"},
    ),
    "retention": ("retention", PERIOD),
    "conversion": (
        "conversion",
        {**PERIOD, "entry_event": "page_view", "goal_event": "purchase"},
    ),
    "paths": ("paths", {**PERIOD, "target_event": "purchase"}),
    "pivot_by_event": (
        "pivot",
        {**PERIOD, "dimension": "event_name", "measures": "count_events"},
    ),
    "pivot_by_country": (
        "pivot",
        {**PERIOD, "dimension": "country", "measures": "unique_users"},
    ),
    "pivot_by_device": (
        "pivot",
        {**PERIOD, "dimension": "device_type", "measures": "unique_users"},
    ),
    "sessions_summary": ("sessions/summary", PERIOD),
    # 19 rows end between two timestamps: a page that cuts through equal ones
    # may legitimately differ from one engine to the next.
    "raw_events_page1": (
        "raw/events",
        {
            **PERIOD,
            "offset": 0,
            "limit": 19,
            "sort_field": "timestamp",
            "sort_order": "asc",
        },
    ),
    "raw_sessions_page1": ("raw/sessions", {**PERIOD, "offset": 0, "limit": 20}),
    "mission_control_aggregate": ("mission-control", PERIOD),
    "mission_control_metric_dau_mau": (
        "mission-control/metric",
        {**PERIOD, "metric": "dau_mau_ratio"},
    ),
    "mission_control_trend_dau_mau": (
        "mission-control/trend",
        {**PERIOD, "metric": "dau_mau_ratio", "granularity": "month"},
    ),
}


@pytest.fixture
def golden(request: pytest.FixtureRequest, engine: str, name: str) -> dict:
    """The expected answer, first rewritten from DuckDB with --generate-golden."""
    file = GOLDEN / f"{name}.json"
    if request.config.getoption("--generate-golden") and engine == "duckdb":
        answer = normalize(name, request.getfixturevalue("answer"))
        file.write_text(json.dumps(answer, indent=2, default=str) + "\n")
    return normalize(name, json.loads(file.read_text()))


@pytest.fixture
def answer(api, connection: str, name: str) -> dict:
    path, params = CASES[name]
    response = api.get(f"/api/{path}", params={"connection_id": connection, **params})
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize("name", CASES)
def test_same_answer_on_every_engine(name: str, answer: dict, golden: dict):
    assert normalize(name, answer) == golden

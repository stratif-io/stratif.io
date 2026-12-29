"""How many times a question goes through all the events, on each engine.

It is most of what a page costs, and an engine says it before it answers. Two things take
time: to read the events, and to put them in order.
"""

import json
from collections.abc import Callable, Iterator

import pytest

from services.analytics.analyses import ANALYSES
from services.analytics.services import query_cache
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.engines.dataset import EVENTS

PERIOD = {"start_date": "2024-06-01", "end_date": "2024-06-30"}
METRIC, TREND = "mission-control/metric", "mission-control/trend"
WORDS = {"event": "purchase", "property": "country", "unit": "week"}


def _words_of(id: str) -> dict[str, str]:
    kinds = {name: word.kind for name, word in ANALYSES[id].words.items()}
    return {name: WORDS[kind] for name, kind in kinds.items() if kind in WORDS}


# A page asks these ones. A new analysis is asked too.
QUESTIONS: dict[str, tuple[str, dict]] = {
    "events": (METRIC, {"metric": "total_events"}),
    "people": (METRIC, {"metric": "unique_users"}),
    "visits": (METRIC, {"metric": "total_sessions"}),
    "DAU / MAU": (METRIC, {"metric": "dau_mau_ratio", **PERIOD}),
    "curve": (TREND, {"metric": "unique_users", "granularity": "month"}),
    "story": ("story", {}),
    "breaks": ("breaks", {"end_date": "2024-12-31"}),
    "pivot": ("pivot", {"row_dimensions": "country", "measures": "unique_users"}),
    "retention": ("retention", {"granularity": "month"}),
    "first steps": ("path-funnel/first-steps", {}),
    "funnel": ("path-funnel", {"events": "page_view,signup,purchase"}),
    "thread": ("thread", {"thread": '[{"did": "signup"}]'}),
    "thread of some days": (
        "thread",
        {"thread": '[{"from": "2024-06-01", "to": "2024-06-30"}]'},
    ),
    "loyalty": ("loyalty", {}),
    "paths": ("path-analysis", {}),
    "list of people": ("users", {}),
    **{id: (f"analyses/{id}", _words_of(id)) for id in ANALYSES},
}

# How many times a question can read the events, when once is not enough: where an engine
# keeps the steps of a query, then where it does a step again each time that it is named.
# Less is better. Before you write more, see whether another step can give the answer.
READS = {
    "DAU / MAU": (2, 4),  # the period, and the one before
    "curve": (2, 2),  # the first day and the last one, then the days
    "story": (4, 7),
    "breaks": (5, 10),
    "retention": (3, 4),
    "first steps": (2, 8),
    "funnel": (4, 7),
    "thread": (2, 2),
    "thread of some days": (2, 2),
    "loyalty": (3, 4),
    "delays": (2, 1),
    "engagement": (2, 2),
    "lifecycle": (1, 3),
    "signals": (2, 3),
    "sources": (2, 2),
}
# BigQuery is one of these: "BigQuery does not materialize the results".
# https://docs.cloud.google.com/bigquery/docs/best-practices-performance-compute
DO_A_STEP_AGAIN = {"mariadb", "clickhouse"}

# Those that need all the events of a person one after the other. On millions of events, it
# takes more time than all the rest.
IN_ORDER = {"visits": 1, "paths": 1, "breaks": 1}


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    """A table with the name that the questions use: nothing stands between them."""
    with connected("events", EVENTS) as connection:
        yield connection


Explain = Callable[[str], list[tuple]]


@pytest.fixture
def times(
    api, connection, monkeypatch
) -> Callable[[str, Callable[[Explain], int]], int]:
    """How many times a question does something, as its plans say it."""

    def times(name: str, count: Callable[[Explain], int]) -> int:
        counted: list[int] = []
        ask = AnalyticsDatabase._ask

        def explain_and_ask(self, query, params):
            # SQLite looks at an event to know how the dates are written.
            if not query.endswith("LIMIT 1"):
                counted.append(count(lambda how: ask(self, f"{how} {query}", params)))
            return ask(self, query, params)

        monkeypatch.setattr(AnalyticsDatabase, "_ask", explain_and_ask)
        query_cache.invalidate(connection)
        page, words = QUESTIONS[name]
        if name != "first steps":  # They are about everything that people do.
            words = {"filters": '{"country": "US"}', **words}
        answer = api.get(f"/api/{page}", params={"connection_id": connection, **words})
        assert answer.status_code == 200, answer.text
        assert counted
        return sum(counted)

    return times


def _steps(plan: object) -> Iterator[dict]:
    """Every step of a plan written in JSON."""
    if isinstance(plan, dict):
        yield plan
        plan = list(plan.values())
    if isinstance(plan, list):
        for one in plan:
            yield from _steps(one)


def _plan(explain: Explain) -> list[dict]:
    [row] = explain("EXPLAIN (FORMAT JSON)")
    return json.loads(row[-1]) if isinstance(row[-1], str) else row[-1]


# The table, or the copy that an engine makes of it when it is read several times.
READ: dict[str, Callable[[Explain], int]] = {
    "duckdb": lambda explain: sum(
        str(step.get(name, "")).split(".")[-1] == "events"
        for step in _steps(_plan(explain))
        for name in ("Table", "CTE Name")
    ),
    "sqlite": lambda explain: sum(
        row[3].split()[1:2] == ["events"] for row in explain("EXPLAIN QUERY PLAN")
    ),
    "postgresql": lambda explain: sum(
        "events" in (step.get("Relation Name"), step.get("CTE Name"))
        for step in _steps(_plan(explain))
    ),
    "mysql": lambda explain: sum(row[2] == "events" for row in explain("EXPLAIN")),
    "mariadb": lambda explain: sum(row[2] == "events" for row in explain("EXPLAIN")),
    "clickhouse": lambda explain: sum(
        row[0].strip().startswith("ReadFrom") and ".events)" in row[0]
        for row in explain("EXPLAIN")
    ),
}


def _on(*engines: str) -> pytest.MarkDecorator:
    one_by_one = [
        pytest.param(name, marks=pytest.mark.xdist_group(name)) for name in engines
    ]
    return pytest.mark.parametrize("engine", one_by_one, scope="session")


@_on(*READ)
@pytest.mark.parametrize("name", QUESTIONS)
def test_a_question_reads_the_events_as_few_times_as_it_can(engine, times, name):
    most = READS.get(name, (1, 1))[engine in DO_A_STEP_AGAIN]
    assert times(name, READ[engine]) <= most


def _sorts(explain: Explain) -> int:
    """The steps that put every event in order, and not a line for each person."""
    return sum(
        step.get("name", "").strip() in ("WINDOW", "ORDER_BY")
        and any(map(_has_every_event, step["children"]))
        for step in _steps(_plan(explain))
    )


def _has_every_event(step: dict) -> bool:
    if "GROUP_BY" in step["name"] or "AGGREGATE" in step["name"]:
        return False
    return "SCAN" in step["name"] or any(map(_has_every_event, step["children"]))


@_on("duckdb")
@pytest.mark.parametrize("name", QUESTIONS)
def test_a_question_only_sorts_the_events_when_it_is_about_their_order(times, name):
    assert times(name, _sorts) == IN_ORDER.get(name, 0)

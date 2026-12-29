"""Many programs write 9999-12-31 for "never". One such event does not stop the pages."""

from collections.abc import Iterator
from datetime import date

import pytest

from services.analytics.api.pivot import AVAILABLE_DIMENSIONS
from services.analytics.tests.engines.dataset import EventRow

# The last year of ClickHouse comes sooner.
NEVER = {"clickhouse": "2106-02-01 00:00:00"}
EVENTS = [
    ("ann", "2026-01-05 10:00:00", "visit"),
    ("ann", "2026-02-10 10:00:00", "buy"),
    ("bob", "2026-01-20 10:00:00", "visit"),
    ("bob", "never", "buy"),
    ("cleo", "never", "visit"),
]
UNITS = ("day", "week", "month", "quarter", "year")


@pytest.fixture(scope="module")
def connection(connected, engine) -> Iterator[str]:
    never = NEVER.get(engine, "9999-12-31 00:00:00")
    events = [
        EventRow(
            user_id=who,
            timestamp=moment.replace("never", never),
            event_name=name,
            properties="{}",
        )
        for who, moment, name in EVENTS
    ]
    with connected("test_never", events) as connection:
        yield connection


@pytest.mark.parametrize("unit", UNITS)
@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("analyses/lifecycle", {"unit": "{unit}"}),
        ("analyses/habits", {"unit": "{unit}"}),
        ("retention", {"granularity": "{unit}"}),
        ("mission-control/trend", {"metric": "unique_users", "granularity": "{unit}"}),
        ("mission-control/trend", {"metric": "new_users", "granularity": "{unit}"}),
    ],
)
def test_a_page_has_an_answer_in_every_unit(ask, path, params, unit):
    ask(path, **{name: value.format(unit=unit) for name, value in params.items()})


@pytest.mark.parametrize("dimension", AVAILABLE_DIMENSIONS)
def test_a_pivot_has_an_answer_by_every_dimension(ask, dimension):
    ask("pivot", row_dimensions=dimension, measures="unique_users")


@pytest.mark.parametrize("path", ["thread", "story", "loyalty", "raw/events"])
def test_a_page_has_an_answer(ask, path):
    ask(path)


def test_nobody_is_gone_from_a_month_that_has_not_come(ask):
    """The last event that took place is in February."""
    months = [row[0] for row in ask("analyses/lifecycle", unit="month")["rows"]]
    assert months == ["2026-01-01", "2026-02-01"]


def test_the_people_who_came_are_those_until_today(ask):
    crowd = ask("loyalty")["crowd"]
    assert crowd == [["ann", [0, 36]], ["bob", [15]]]


def test_the_curve_of_everything_ends_today(ask):
    line = ask("mission-control/trend", metric="new_users", granularity="month")["data"]
    assert line[-1]["date"] == str(date.today().replace(day=1))

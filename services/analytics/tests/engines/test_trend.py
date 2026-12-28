"""Each figure of Mission Control, day after day or week after week, on every engine.

Seven people come for ten minutes on the days below, and do two things each time.
"""

import json
from collections.abc import Iterator

import pytest

from services.analytics.tests.engines.dataset import EventRow

VISITS = {
    "FR": {
        "ann": ["2024-01-10", "2024-03-04", "2024-03-05", "2024-03-12"],
        "bob": ["2024-03-01", "2024-03-04", "2024-03-06"],
        "eve": ["2024-03-05"],
        "fay": ["2023-10-01", "2024-01-31"],
        "gil": ["2023-06-05", "2023-07-05", "2023-08-05"],
    },
    "UK": {
        "cat": ["2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08"],
        "dan": ["2024-02-28", "2024-03-11"],
        "eve": ["2024-03-12"],
    },
}
EVENTS = [
    EventRow(
        user_id=person,
        timestamp=f"{day} {time}",
        event_name="visit",
        properties=json.dumps({"country": country}),
    )
    for country, people in VISITS.items()
    for person, days in people.items()
    for day in days
    for time in ("10:00:00", "10:10:00")
]

# From Monday the 4th to Wednesday the 13th of March 2024.
PERIOD = {"start_date": "2024-03-04", "end_date": "2024-03-13"}
# The first five figures say nothing of a day without anybody.
LINES = {
    "total_events": [4, 6, 4, 2, 2, None, None, 2, 4, None],
    "unique_users": [2, 3, 2, 1, 1, None, None, 1, 2, None],
    "total_sessions": [2, 3, 2, 1, 1, None, None, 1, 2, None],
    "avg_session_duration_sec": [600, 600, 600, 600, 600, None, None, 600, 600, None],
    "avg_events_per_session": [2, 2, 2, 2, 2, None, None, 2, 2, None],
    # The very first time of cat and eve. The others came before the period.
    "new_users": [0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
    "returning_users": [1, 1, 2, 1, 1, 0, 0, 1, 2, 0],
    # Ann had not come since January.
    "resurrected_users": [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    # Here the day before, and not that day.
    "churned_users": [0, 1, 2, 1, 0, 1, 0, 0, 1, 2],
    "retention_rate": [0, 0.5, 0.3333, 0.5, 1, 0, 0, 0, 0, 0],
    "wau": [3, 5, 4, 4, 4, 4, 4, 5, 5, 4],
    "avg_active_days": [1, 1, 1, 1, 1, 0, 0, 1, 1, 0],
    "power_users": [0] * 10,
    "dau_mau_ratio": [0.6667, 0.6, 0.4, 0.2, 0.2, 0, 0, 0.2, 0.4, 0],
}
IN_FRANCE = {
    "total_events": [4, 4, 2, None, None, None, None, None, 2, None],
    "unique_users": [2, 2, 1, None, None, None, None, None, 1, None],
    "total_sessions": [2, 2, 1, None, None, None, None, None, 1, None],
    "avg_session_duration_sec": [600] * 3 + [None] * 5 + [600, None],
    "avg_events_per_session": [2, 2, 2, None, None, None, None, None, 2, None],
    "new_users": [0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    "returning_users": [1, 1, 1, 0, 0, 0, 0, 0, 1, 0],
    "resurrected_users": [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    "churned_users": [0, 1, 2, 1, 0, 0, 0, 0, 0, 1],
    "retention_rate": [0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0],
    "wau": [2, 3, 3, 3, 3, 3, 3, 3, 2, 1],
    "avg_active_days": [1, 1, 1, 0, 0, 0, 0, 0, 1, 0],
    "power_users": [0] * 10,
    "dau_mau_ratio": [1, 0.6667, 0.3333, 0, 0, 0, 0, 0, 0.3333, 0],
}

LINE = pytest.mark.parametrize("metric", LINES)
PLACE = pytest.mark.parametrize(
    ("filters", "lines"),
    [({}, LINES), ({"country": "FR"}, IN_FRANCE)],
    ids=["everywhere", "in France"],
)


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_visits", EVENTS) as connection:
        yield connection


def figures(points) -> dict[str, float]:
    """The figures that are not zero, by day."""
    return {str(day)[:10]: float(value) for day, value in points if float(value)}


@LINE
@PLACE
def test_a_figure_day_after_day(ask, metric, filters, lines):
    question = {"metric": metric, "filters": json.dumps(filters), **PERIOD}
    points = ask("mission-control/trend", **question)["data"]
    assert {point["date"][:10]: point["value"] for point in points} == {
        f"2024-03-{day:02}": value
        for day, value in enumerate(lines[metric], start=4)
        if value is not None
    }


def whole(*units: tuple[str, str]) -> dict[str, tuple[str, str]]:
    """The first and the last day of some units, by the name of the unit: its first day."""
    return {first: (first, last) for first, last in units}


DAYS = whole(*((day, day) for day in ("2024-03-04", "2024-03-05", "2024-03-06")))
WEEKS = whole(
    ("2024-02-26", "2024-03-03"),
    ("2024-03-04", "2024-03-10"),
    ("2024-03-11", "2024-03-17"),
)
MONTHS = whole(
    ("2024-01-01", "2024-01-31"),
    ("2024-02-01", "2024-02-29"),
    ("2024-03-01", "2024-03-31"),
)
QUARTERS = whole(("2023-10-01", "2023-12-31"), ("2024-01-01", "2024-03-31"))
YEARS = whole(("2023-01-01", "2023-12-31"), ("2024-01-01", "2024-12-31"))
# The period starts in the middle of the first one, and stops in the middle of the last.
CUT_DAYS = {
    "2024-03-05": ("2024-03-05T10:05:00", "2024-03-05"),
    "2024-03-06": ("2024-03-06", "2024-03-06T10:05:00"),
}
CUT_WEEKS = {
    "2024-03-04": ("2024-03-05", "2024-03-10"),
    "2024-03-11": ("2024-03-11", "2024-03-12"),
}

FRANCE = '{"country": "FR"}'
WITH_THE_UNIT_BEFORE = ["churned_users", "retention_rate"]
IN_THEIR_UNIT = [
    metric for metric in LINES if metric not in (*WITH_THE_UNIT_BEFORE, "dau_mau_ratio")
]


@pytest.mark.parametrize(
    ("metric", "unit", "units", "filters"),
    [
        pytest.param(metric, unit, units, filters, id=f"{metric}-{name}")
        for name, unit, units, filters, metrics in (
            ("days", "day", DAYS, FRANCE, IN_THEIR_UNIT + WITH_THE_UNIT_BEFORE),
            ("weeks", "week", WEEKS, "{}", IN_THEIR_UNIT + WITH_THE_UNIT_BEFORE),
            ("months", "month", MONTHS, FRANCE, IN_THEIR_UNIT),
            ("quarters", "quarter", QUARTERS, "{}", ["returning_users", "wau"]),
            ("years", "year", YEARS, "{}", ["returning_users", "wau"]),
            ("cut days", "day", CUT_DAYS, "{}", IN_THEIR_UNIT),
            ("cut weeks", "week", CUT_WEEKS, FRANCE, IN_THEIR_UNIT),
        )
        for metric in metrics
    ],
)
def test_a_point_is_the_number_of_its_unit(ask, metric, unit, units, filters):
    """The number of the tab, asked for this unit alone."""
    question = {"metric": metric, "filters": filters}
    (start, _), *_, (_, end) = units.values()
    line = ask(
        "mission-control/trend",
        **question,
        granularity=unit,
        start_date=start,
        end_date=end,
    )
    alone = {
        name: ask("mission-control/metric", **question, start_date=first, end_date=last)
        for name, (first, last) in units.items()
    }
    assert figures(point.values() for point in line["data"]) == figures(
        (name, answer["current"]) for name, answer in alone.items()
    )


@pytest.mark.parametrize(
    ("unit", "start", "end", "churned", "retained"),
    [
        ("day", "2024-03-05", "2024-03-06T09:00:00", [1, 3], [0.5, 0]),
        ("day", "2024-03-05T12:00:00", "2024-03-06", [2, 2], [0, 0.3333]),
        ("week", "2024-03-06", "2024-03-11", [1, 4], [0.5, 0]),
        ("month", "2024-02-01", "2024-04-30", [2, 0, 5], [0, 1, 0]),
        ("quarter", "2024-01-01", "2024-06-30", [0, 6], [1, 0]),
        ("year", "2024-01-01", "2025-12-31", [1, 6], [0.5, 0]),
    ],
)
def test_the_unit_before_is_whole(ask, unit, start, end, churned, retained):
    """The day, the week or the month of the calendar, even when the period cuts it."""
    question = {"granularity": unit, "start_date": start, "end_date": end}
    lines = [
        ask("mission-control/trend", metric=metric, **question)["data"]
        for metric in WITH_THE_UNIT_BEFORE
    ]
    assert [[point["value"] for point in line] for line in lines] == [churned, retained]


@pytest.mark.parametrize(
    ("unit", "start", "returning", "resurrected"),
    [
        ("day", "2023-07-05", {"2023-07-05": 1}, {"2023-08-05": 1}),
        # From the Saturday that starts the period, not from the Monday before it.
        ("week", "2023-08-05", {}, {"2023-07-31": 1}),
    ],
)
def test_more_than_thirty_days_is_a_long_time(ask, unit, start, returning, resurrected):
    """Gil comes back after 30 days, then after 31."""
    period = {"start_date": start, "end_date": "2023-08-09"}
    lines = [
        ask("mission-control/trend", metric=metric, granularity=unit, **period)["data"]
        for metric in ("returning_users", "resurrected_users")
    ]
    assert [figures(point.values() for point in line) for line in lines] == [
        returning,
        resurrected,
    ]


@pytest.mark.parametrize(
    ("unit", "start", "end", "line"),
    [
        ("day", "2024-03-04", "2024-03-05T09:00:00", [0.6667, 0]),
        ("day", "2024-03-05T12:00:00", "2024-03-06", [0.6, 0.4]),
        ("week", "2024-03-04", "2024-03-13", [0.2952, 0.2]),
        # Nobody came in the month before the 5th.
        ("month", "2023-05-01", "2023-06-10", [0, 0.1667]),
    ],
)
def test_dau_mau_of_a_week_is_the_average_of_its_days(ask, unit, start, end, line):
    question = {"granularity": unit, "start_date": start, "end_date": end}
    points = ask("mission-control/trend", metric="dau_mau_ratio", **question)["data"]
    assert [point["value"] for point in points] == line


def test_the_dau_mau_of_a_period_is_the_average_of_its_days(ask):
    answer = ask("mission-control/metric", metric="dau_mau_ratio", **PERIOD)
    line = sum(share or 0 for share in LINES["dau_mau_ratio"])
    # In the ten days before, dan came one day and bob another one: one of two, twice.
    assert (answer["current"], answer["previous"]) == (
        round(line / 10, 4),
        round((0.5 + 0.5) / 10, 4),
    )


@pytest.mark.parametrize(
    ("start", "end", "number"),
    [
        # Gil is the first of all, on the 5th. The line starts there.
        ("2023-06-01", "2023-06-10", 1 / 6),
        # Gil came on August 5, then nobody until fay, on October 1.
        ("2023-09-01", "2023-10-02", 1 / 5),
        ("2023-09-10", "2023-09-20", 0),
    ],
)
def test_a_day_that_follows_nobody_for_a_month_has_no_dau_mau(ask, start, end, number):
    period = {"start_date": start, "end_date": end}
    answer = ask("mission-control/metric", metric="dau_mau_ratio", **period)
    assert answer["current"] == round(number, 4)


SIGNED_OUT = """
    CREATE TABLE test_signed_out (
        user_id VARCHAR NULL, timestamp TIMESTAMP, event_name VARCHAR
    ) {options};
    INSERT INTO test_signed_out VALUES
        ('ann', '2024-03-04 10:00:00', 'visit'),
        (NULL, '2024-03-05 02:00:00', 'report sent'),
        (NULL, '2024-03-06 02:00:00', 'report sent')
"""


def test_an_event_without_a_person_is_nobody_in_dau_mau(api, ask, filled, engine):
    options = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, SIGNED_OUT.format(options=options))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    schema = {"events_table": found["events_table"], **found["suggestions"]}
    assert api.put(url, json=schema).status_code == 200
    question = {"start_date": "2024-03-04", "end_date": "2024-03-06"}
    answer = ask(
        "mission-control/metric",
        metric="dau_mau_ratio",
        connection_id=connection,
        **question,
    )
    assert answer["current"] == round(1 / 3, 4)


@pytest.mark.parametrize("metric", ["resurrected_users", "wau", "dau_mau_ratio"])
def test_the_days_of_people_have_no_hours(ask, metric):
    question = {"metric": metric, **PERIOD}
    assert ask("mission-control/trend", granularity="hour", **question) == ask(
        "mission-control/trend", granularity="day", **question
    )


@pytest.mark.parametrize(("unit", "filters"), [("day", "{}"), ("week", FRANCE)])
@LINE
def test_its_sql_gives_the_same_figures(ask, run, metric, unit, filters):
    """One query for the whole period."""
    if metric == "dau_mau_ratio":
        unit = "day"
    answer = ask(
        "mission-control/trend",
        metric=metric,
        granularity=unit,
        filters=filters,
        **PERIOD,
    )
    assert answer["sql"].startswith(("SELECT ", "WITH "))
    decimals = 2 if metric.startswith("avg_") else 4
    rows = [
        (day, round(float(value or 0), decimals)) for day, value in run(answer["sql"])
    ]
    assert figures(rows) == figures(point.values() for point in answer["data"])


@pytest.mark.parametrize("unit", ["hour", "day", "week", "month", "quarter", "year"])
def test_the_line_of_new_people_adds_up_to_their_number(ask, unit):
    question = {"metric": "new_users", **PERIOD}
    points = ask("mission-control/trend", granularity=unit, **question)["data"]
    number = ask("mission-control/metric", **question)["current"]
    assert sum(point["value"] for point in points) == number == 2


@pytest.mark.parametrize("metric", ["unique_users", "churned_users"])
def test_a_line_without_anybody(ask, metric):
    line = ask("mission-control/trend", metric=metric, filters='{"user_id": "zoe"}')
    assert line["data"] == []
    assert line["sql"].startswith("SELECT ")

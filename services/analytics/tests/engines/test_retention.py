"""Who comes back, on every engine. All ten people arrive on 2023-01-01 at 10:00."""

import json
from datetime import date, timedelta

import pytest

from services.analytics.api.retention import _start_of_unit


# The data stops on 2024-12-15: the second year is not over.
@pytest.mark.parametrize(
    ("granularity", "cohort", "series"),
    [
        (
            "week",
            "2022-12-26",
            [100, 100, 100, 0, 0, 100, 100, 100, 0, 100, 100, 100, 0],
        ),
        ("month", "2023-01-01", [100] * 7),
        ("quarter", "2023-01-01", [100] * 5),
        ("year", "2023-01-01", [100, None, None, None]),
    ],
)
def test_a_unit_that_is_not_over_is_null(ask, granularity, cohort, series):
    assert ask("retention", granularity=granularity)["data"] == [
        {
            "cohort_date": cohort,
            "cohort_size": 10,
            "people_series": [share and share // 10 for share in series],
            "retention_series": series,
        }
    ]


@pytest.mark.parametrize("later", [0, 1, 3])
@pytest.mark.parametrize("unit", ["day", "week", "month"])
def test_a_thread_finds_those_who_came_back(ask, unit, later):
    [cohort] = ask("retention", granularity=unit)["data"]
    arrival = date.fromisoformat(cohort["cohort_date"])
    first = _start_of_unit(arrival, later, unit)
    last = _start_of_unit(arrival, later + 1, unit) - timedelta(days=1)
    new = {"analysis": "lifecycle", "count": "New", "row": str(arrival), "unit": unit}
    came = {"from": str(first), "to": str(last)}
    thread = ask("thread", thread=json.dumps([new, came]))
    assert thread["people"] == cohort["people_series"][later]


@pytest.mark.parametrize(
    ("period", "sizes"),
    [
        ({"start_date": "2023-01-01T10:00:00"}, [10]),
        ({"start_date": "2023-01-01T10:00:01"}, []),
        ({"end_date": "2023-01-01T10:00:00"}, [10]),
        ({"end_date": "2023-01-01T09:59:59"}, []),
    ],
)
def test_a_time_cuts_by_the_moment_people_arrived(ask, period, sizes):
    cohorts = ask("retention", **period)["data"]
    assert [cohort["cohort_size"] for cohort in cohorts] == sizes


@pytest.mark.parametrize(
    ("period", "sizes"),
    [({"start_date": "2022-12-27"}, []), ({"end_date": "2022-12-26"}, [10])],
)
def test_the_period_keeps_the_weeks_that_start_in_it(ask, period, sizes):
    cohorts = ask("retention", granularity="week", **period)["data"]
    assert [cohort["cohort_size"] for cohort in cohorts] == sizes

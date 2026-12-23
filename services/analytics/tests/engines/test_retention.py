"""Who comes back, on every engine. All ten people arrive on 2023-01-01 at 10:00."""

import pytest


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
        {"cohort_date": cohort, "cohort_size": 10, "retention_series": series}
    ]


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

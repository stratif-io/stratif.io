"""The figures of a period that is not over, and of the one before, on every engine.

Ten people come on days 1, 8 and 15 of each month from 10:00 to 10:20, in five steps
done by 10, 9, 7, 4 and 4 of them.
"""

import pytest

NOBODY = {
    "total_events": 0,
    "unique_users": 0,
    "total_sessions": 0,
    "avg_session_duration_sec": 0,
    "avg_events_per_session": 0,
    "new_users": 0,
    "returning_users": 0,
    "resurrected_users": 0,
    "churned_users": 0,
    "retention_rate": 0,
    "wau": 0,
    "avg_active_days": 0,
    "power_users": 0,
    "dau_mau_ratio": 0,
}
EVERYBODY = {
    **NOBODY,
    "total_events": 34,
    "unique_users": 10,
    "total_sessions": 10,
    "avg_session_duration_sec": 720,
    "avg_events_per_session": 3.4,
    "returning_users": 10,
    "retention_rate": 1,
    "wau": 10,
    "avg_active_days": 1,
    "dau_mau_ratio": 1,
}
UNTIL_10_10 = {
    **EVERYBODY,
    "total_events": 26,
    "avg_session_duration_sec": 480,
    "avg_events_per_session": 2.6,
}


@pytest.mark.parametrize(
    ("start", "end", "current", "previous"),
    [
        # All they ever did, on 72 days. The last of them is more than a week before
        # the end.
        (
            "2023-01-01",
            "2024-12-31",
            {
                **NOBODY,
                "total_events": 2448,
                "unique_users": 10,
                "total_sessions": 720,
                "avg_session_duration_sec": 720,
                "avg_events_per_session": 3.4,
                "new_users": 10,
                "avg_active_days": 72,
                "power_users": 10,
                "dau_mau_ratio": 1,
            },
            NOBODY,
        ),
        ("2024-12-09", "2024-12-15", EVERYBODY, EVERYBODY),
        ("2024-12-09", "2024-12-15T10:10:00", UNTIL_10_10, UNTIL_10_10),
        # Nobody came yet on the 15th. The ten people of the 8th are in the period
        # before, which stops on the 9th at 9:00.
        (
            "2024-12-10",
            "2024-12-15T09:00:00",
            {**NOBODY, "churned_users": 10, "dau_mau_ratio": 1},
            EVERYBODY,
        ),
        # The same, one day longer: at 9:00 on the 8th, nobody had come either.
        (
            "2024-12-09",
            "2024-12-15T09:00:00",
            {**NOBODY, "dau_mau_ratio": 1},
            {**NOBODY, "dau_mau_ratio": 1},
        ),
        # The very first day.
        ("2022-12-26", "2023-01-01T09:00:00", NOBODY, NOBODY),
        # Before that hour of the very first day, there was nobody to come back.
        (
            "2023-01-02",
            "2023-01-09T09:00:00",
            {**EVERYBODY, "retention_rate": 0},
            NOBODY,
        ),
        # The first visit started before the period: it is not counted, nobody is new.
        (
            "2023-01-01T10:05:00",
            "2023-01-08T10:05:00",
            {
                **EVERYBODY,
                "total_events": 24 + 19,
                "avg_session_duration_sec": 270,
                "avg_events_per_session": 1.9,
                "retention_rate": 0,
                "avg_active_days": 1.9,
            },
            NOBODY,
        ),
    ],
)
def test_the_period_before_stops_at_the_same_time(ask, start, end, current, previous):
    answers = {
        metric: ask(
            "mission-control/metric", metric=metric, start_date=start, end_date=end
        )
        for metric in NOBODY
    }
    assert {name: answer["current"] for name, answer in answers.items()} == current
    assert {name: answer["previous"] for name, answer in answers.items()} == previous


@pytest.mark.parametrize(
    ("metric", "start", "end", "breakdown"),
    [
        (
            "retention_rate",
            "2024-12-09",
            "2024-12-15T09:00:00",
            {"retained_count": 0, "prev_unique_users": 0},
        ),
        (
            "dau_mau_ratio",
            "2023-01-01",
            "2023-01-01T09:00:00",
            {"avg_dau": 0, "mau_30d": 0},
        ),
    ],
)
def test_the_breakdown_stops_at_the_same_time(ask, metric, start, end, breakdown):
    period = {"start_date": start, "end_date": end}
    answer = ask("mission-control/metric", metric=metric, **period)
    assert answer["breakdown"] == breakdown

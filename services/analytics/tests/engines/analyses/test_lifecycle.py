"""Who is new, who stays, who is back and who is gone, week after week."""

WEEKS = {"unit": "week"}


def test_everybody_is_somewhere_each_week(analyse):
    """Fay is not new in January: she came in December. Those who are gone count less."""
    answer = analyse("lifecycle", **WEEKS)
    assert [column["name"] for column in answer["columns"]] == [
        "Week",
        "Here again",
        "Back",
        "New",
        "Gone",
    ]
    assert answer["rows"] == [
        ["2026-01-05", 0, 0, 3, 0],  # ann, bob, cleo
        ["2026-01-12", 1, 1, 1, -2],  # ann stays, fay is back, dan is new
        ["2026-01-19", 1, 1, 1, -2],  # ann stays, bob is back, eve is new
    ]


def test_a_week_where_nobody_came_still_lost_people(analyse):
    asked = {"start_date": "2026-01-19", "end_date": "2026-02-01"}
    assert analyse("lifecycle", **WEEKS, **asked)["rows"] == [
        ["2026-01-19", 1, 1, 1, -2],
        ["2026-01-26", 0, 0, 0, -3],
    ]


def test_the_first_and_the_last_week_are_whole(analyse):
    """From a Wednesday to a Tuesday: what happened on Monday counts."""
    asked = {"start_date": "2026-01-07", "end_date": "2026-01-13"}
    assert analyse("lifecycle", **WEEKS, **asked)["rows"] == [
        ["2026-01-05", 0, 0, 3, 0],
        ["2026-01-12", 1, 1, 1, -2],
    ]


def test_the_title_says_whether_more_people_come_than_leave(analyse):
    answer = analyse("lifecycle", **WEEKS)
    assert answer["title"] == "A typical week gains 2 people and loses 2"
    assert answer["detail"] == (
        "In the week of Jan 19, 1 person was new, 1 was back, 1 was here again and 2 "
        "were gone."
    )


def test_months_have_their_own_length(analyse):
    asked = {"start_date": "2025-12-01", "end_date": "2026-02-28", "unit": "month"}
    assert analyse("lifecycle", **asked)["rows"] == [
        ["2025-12-01", 0, 0, 1, 0],
        ["2026-01-01", 1, 0, 5, 0],
        ["2026-02-01", 0, 0, 0, -6],
    ]


def test_everything_there_is_stops_with_the_last_event(ask):
    """Nobody is gone in February: nobody knows what happened then."""
    months = [month for month, *_ in ask("analyses/lifecycle", unit="month")["rows"]]
    assert months == ["2025-12-01", "2026-01-01"]


def test_only_the_events_of_the_question_count(analyse):
    asked = {"filters": '{"event_name": "sign up"}', **WEEKS}
    assert analyse("lifecycle", **asked)["rows"] == [
        ["2026-01-05", 0, 0, 1, 0],
        ["2026-01-12", 0, 0, 0, -1],
        ["2026-01-19", 0, 0, 2, 0],
    ]

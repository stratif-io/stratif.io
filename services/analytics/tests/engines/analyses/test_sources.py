"""Where new people come from, and what those of each place do next."""


def test_people_come_from_where_they_were_first_seen(analyse):
    """Bob comes back from the newsletter, but Google brought him."""
    answer = analyse("sources", by="utm_source", event="buy")
    assert [column["name"] for column in answer["columns"]] == [
        "utm source",
        "New people",
        "Then did it",
        "Share",
    ]
    assert answer["rows"] == [
        ["google", 2, 0, 0.0],
        ["newsletter", 2, 2, 1.0],
        [None, 1, 0, 0.0],
    ]


def test_somebody_who_came_before_is_not_new(analyse):
    """Fay came in December, from Google."""
    december = {"start_date": "2025-12-01", "end_date": "2025-12-31"}
    answer = analyse("sources", by="utm_source", event="buy", **december)
    assert answer["rows"] == [["google", 1, 0, 0.0]]


def test_the_title_says_who_brings_the_most_people(analyse):
    answer = analyse("sources", by="utm_source", event="buy")
    assert answer["title"] == "40% of new people come from google"
    assert answer["detail"] == "2 people of 5 then did “buy”: 40%."


def test_what_they_did_after_the_period_does_not_count(analyse):
    answer = analyse("sources", by="utm_source", event="buy", end_date="2026-01-06")
    assert answer["rows"] == [["google", 2, 0, 0.0], ["newsletter", 1, 0, 0.0]]


def test_people_can_be_told_apart_by_the_first_thing_they_did(analyse):
    """Every database has this one, even when its events have no property."""
    answer = analyse("sources", by="event_name", event="buy")
    assert answer["title"] == "100% of new people start with “visit”"
    assert answer["columns"][0]["name"] == "event"
    assert answer["rows"] == [["visit", 5, 2, 0.4]]

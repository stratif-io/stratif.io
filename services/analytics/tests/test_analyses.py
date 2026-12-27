"""What the analyses say of the numbers they get, whatever the engine."""

import pytest

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.words import did, do, duration, percent
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.conftest import _make_test_db


@pytest.fixture
def answer():
    """What an analysis says of these rows: ``answer("signals", rows, event="buy")``."""

    def answer(name: str, rows: list[tuple], unit: str = "day", **words: str):
        with _make_test_db() as db:
            return ANALYSES[name].answer(Asked(db, words, unit=unit), rows)

    return answer


def test_one_person_is_no_signal(answer):
    """Among 200 people, 20 bought. The only one who asked for help did."""
    totals = 200, 20
    rows = [("help", 1, 1, *totals), ("price list", 50, 15, *totals)]
    signals = answer("signals", rows, event="buy")
    assert [event for event, *_ in signals.rows] == ["price list"]
    assert signals.title == "30% of those who do “price list” then do “buy”"
    assert signals.detail.startswith("Only 3% of the others do it.")


def test_what_chance_would_explain_is_no_signal(answer):
    """13% against 10%, but it is 17 people against 79."""
    rows = [("price list", 133, 17, 923, 96)]
    signals = answer("signals", rows, event="buy")
    assert signals.rows == []
    assert signals.title == "Nothing tells those who do “buy” from the others"


def test_two_people_at_the_goal_are_too_few_to_compare(answer):
    rows = [("price list", 60, 2, 167, 2)]
    signals = answer("signals", rows, event="buy")
    assert signals.rows == []
    assert signals.title == "Only 2 people did “buy”"
    assert [column.name for column in signals.columns][0] == "Event"
    assert signals.detail == "This is too few to say what goes with it."


def test_the_strongest_signal_comes_first(answer):
    """All who are asked to pay are close to it, but they are few."""
    totals = 1000, 100
    rows = [("rare", 10, 10, *totals), ("common", 300, 90, *totals)]
    signals = answer("signals", rows, event="buy").rows
    assert [event for event, *_ in signals] == ["common", "rare"]


def test_the_best_source_is_one_that_brings_enough_people(answer):
    totals = 4, 1000, 60
    rows = [
        ("google", 600, 12, *totals),
        ("newsletter", 350, 42, *totals),
        ("a friend", 2, 2, *totals),
    ]
    sources = answer("sources", rows, by="utm_source", event="buy")
    assert sources.title == "60% of new people come from google"
    assert sources.detail == (
        "60 people of 1,000 then did “buy”: 6%. Those from newsletter do it the most: 12%."
    )
    assert sources.rows[-1] == ["1 other", 48, 4, 4 / 48]


def test_a_person_without_a_referrer_comes_from_an_unknown_place(answer):
    totals = 2, 900, 60
    rows = [(None, 600, 30, *totals), ("github.com", 300, 30, *totals)]
    sources = answer("sources", rows, by="referrer", event="buy")
    assert sources.title == "67% of new people come from an unknown place"
    assert sources.detail.startswith(
        "It can be a typed address, a bookmark, a link in an app or an email, or a robot. "
        "60 people of 900 then did “buy”: 7%."
    )


def test_another_property_that_is_missing_says_nothing_of_the_place(answer):
    totals = 2, 900, 60
    rows = [(None, 600, 30, *totals), ("google", 300, 30, *totals)]
    sources = answer("sources", rows, by="utm_source", event="buy")
    assert sources.title == "67% of new people come with no utm source"


def test_a_property_that_no_first_event_has_is_said(answer):
    rows = [(None, 1_000, 60, 1, 1_000, 60)]
    sources = answer("sources", rows, by="utm_source", event="buy")
    assert sources.title == "The first event of new people has no utm source"
    assert sources.detail == (
        "This is where the answer is read: choose a property that it has."
    )


def test_a_first_event_can_be_the_best_source(answer):
    totals = 2, 1_000, 60
    rows = [("Home", 700, 14, *totals), ("Pricing", 300, 46, *totals)]
    sources = answer("sources", rows, by="event_name", event="buy")
    assert sources.title == "70% of new people start with “Home”"
    assert sources.detail == (
        "60 people of 1,000 then did “buy”: 6%. "
        "Those who start with “Pricing” do it the most: 15%."
    )


def test_a_source_that_does_as_well_as_the_others_is_not_the_best(answer):
    """54% against 53%."""
    totals = 2, 12_000, 6_340
    rows = [("google", 11_050, 5_830, *totals), ("instagram", 950, 510, *totals)]
    sources = answer("sources", rows, by="referrer", event="buy")
    assert sources.detail == "6,340 people of 12,000 then did “buy”: 53%."


@pytest.mark.parametrize(
    "event, done, seen",
    [
        ("sign up", "did “sign up”", "do “sign up”"),
        ("/demo", "saw /demo", "see /demo"),
        ("shop.example/", "saw shop.example/", "see shop.example/"),
        ("and/or used", "did “and/or used”", "do “and/or used”"),
    ],
)
def test_a_page_is_seen_and_anything_else_is_done(event, done, seen):
    assert (did(event), do(event)) == (done, seen)


def test_a_long_address_is_cut():
    assert did(f"/{'a' * 100}") == f"saw /{'a' * 79}…"


def test_the_signals_of_a_page(answer):
    totals = 200, 20
    signals = answer("signals", [("/pricing", 50, 15, *totals)], event="/buy")
    assert signals.title == "30% of those who see /pricing then see /buy"
    assert signals.detail.startswith("Only 3% of the others see it.")

    signals = answer("signals", [("/pricing", 50, 20, *totals)], event="/buy")
    assert signals.detail.startswith("Nobody sees it without /pricing.")


def test_the_sources_that_lead_to_a_page(answer):
    rows = [("/home", 700, 14, 2, 1_000, 60), ("/pricing", 300, 46, 2, 1_000, 60)]
    sources = answer("sources", rows, by="event_name", event="/buy")
    assert sources.title == "70% of new people start with /home"
    assert sources.detail == (
        "60 people of 1,000 then saw /buy: 6%. "
        "Those who start with /pricing see it the most: 15%."
    )


def test_how_often_people_see_a_page(answer):
    habits = answer("habits", [(1, 3), (2, 1)], event="/demo")
    assert habits.title == "75% of the people saw /demo on one day only"


def test_the_time_from_a_page_to_another(answer):
    delays = answer("delays", [(-1, 4, None)], start="/demo", end="/buy")
    assert delays.title == "Nobody saw /buy after /demo"


def test_what_comes_after_a_month_of_days_is_one_column(answer):
    rows = [(1, 10), (31, 1), (40, 2)]
    habits = answer("habits", rows, event=None).rows
    assert len(habits) == 31
    assert habits[-1] == ["31 or more", 3]


def test_regular_people_can_be_those_of_more_than_a_month(answer, monkeypatch):
    monkeypatch.setattr(
        AnalyticsDatabase, "get_power_user_threshold_days", lambda _: 35
    )
    habits = answer("habits", [(1, 10), (31, 1), (40, 2)], event=None)
    assert habits.detail == "2 people of 13 came on 35 days or more."


NEW_IDENTITY = "Some tools, like Umami, give everybody a new identity each month."


@pytest.mark.parametrize(
    ("unit", "back", "is_said"),
    [("month", 0, True), ("month", 1, False), ("week", 0, False)],
)
def test_nobody_seen_again_may_come_from_the_tool(answer, unit, back, is_said):
    """Everybody is new and then gone, as with a tool that forgets them."""
    first, second = {
        "month": ("2026-01-01", "2026-02-01"),
        "week": ("2026-01-05", "2026-01-12"),
    }[unit]
    rows = [(first, 0, 0, 40, 0), (second, 0, back, 30, 40)]
    detail = answer("lifecycle", rows, unit=unit).detail
    assert detail.endswith(NEW_IDENTITY) == is_said


@pytest.mark.parametrize(
    ("unit", "title", "detail"),
    [
        ("day", "Nobody came on more than one day", ""),
        ("month", "Nobody came in more than one month", NEW_IDENTITY),
    ],
)
def test_nobody_comes_twice(answer, unit, title, detail):
    habits = answer("habits", [(1, 40)], unit=unit, event=None)
    assert (habits.title, habits.detail) == (title, detail)


def test_a_first_month_lost_nobody_yet(answer):
    lifecycle = answer("lifecycle", [("2026-01-01", 0, 0, 40, 0)], unit="month")
    assert lifecycle.detail == (
        "In January 2026, 40 people were new, 0 were back, 0 were here again and 0 "
        "were gone."
    )


@pytest.mark.parametrize(
    ("seconds", "said"),
    [
        (1, "1 second"),
        (60, "1 minute"),
        (61, "61 seconds"),
        (330, "6 minutes"),
        (3_600, "1 hour"),
        (7_300, "3 hours"),
        (86_400, "1 day"),
        (200_000, "3 days"),
    ],
)
def test_a_duration_in_words(seconds, said):
    assert duration(seconds) == said


@pytest.mark.parametrize(
    ("part", "whole", "said"),
    [(1, 3, "33%"), (1, 1000, "under 1%"), (999, 1000, "over 99%"), (0, 0, "0%")],
)
def test_a_share_in_words(part, whole, said):
    assert percent(part, whole) == said

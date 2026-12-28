"""What the analyses say of the numbers they get, whatever the engine."""

from collections.abc import Callable
from datetime import date, timedelta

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


def test_everybody_from_one_place_are_counted(answer):
    """100% says nothing: this can be the condition of the question itself."""
    rows = [("Meta Ads", 3_120, 60, 1, 3_120, 60)]
    sources = answer("sources", rows, by="source", event="buy")
    assert sources.title == "3,120 new people came from Meta Ads"
    assert sources.detail == "60 people of 3,120 then did “buy”: 2%."
    alone = answer("sources", [("Meta Ads", 1, 0, 1, 1, 0)], by="source", event="buy")
    assert alone.title == "1 new person came from Meta Ads"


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


UTC = "The hours are those of the warehouse, most often UTC."


GROUPS = [
    # A value, its people, those who did a single thing and those who came back.
    ("google", 500, 200, 40),
    ("newsletter", 100, 30, 40),
    (None, 400, 170, 40),
]


@pytest.fixture
def engagement(answer):
    """What it says of these groups: ``engagement(GROUPS)``."""

    def engagement(groups: list[tuple], by: str = "utm_source"):
        totals = [sum(one[at] for one in groups) for at in (1, 2, 3)]
        rows = [(*one, len(groups), *totals) for one in groups]
        return answer("engagement", rows, by=by)

    return engagement


def test_the_group_that_sets_itself_apart(engagement):
    said = engagement(GROUPS)
    assert said.title == (
        "40% of people with utm source newsletter came back on another day, "
        "against 9% of the others"
    )
    assert said.detail == (
        "Out of 1,000 people, 400 did a single thing and 120 came back on another day."
    )


def test_nobody_is_a_word(engagement):
    assert engagement([("Free", 1_200, 0, 1_050)], by="plan").detail == (
        "Out of 1,200 people, none did a single thing and 1,050 came back on another day."
    )


def test_a_group_can_also_do_less_than_the_others(engagement):
    versions = [("5.2", 200, 180, 5), ("5.1", 400, 160, 10), ("5.0", 400, 160, 10)]
    assert engagement(versions, by="app_version").title == (
        "10% of people with app version 5.2 did more than one thing, "
        "against 60% of the others"
    )


def test_few_people_come_back_and_twice_as_many_of_a_group(engagement):
    groups = [("google", 5_000, 2_500, 100), ("newsletter", 5_000, 2_500, 200)]
    assert engagement(groups).title == (
        "4% of people with utm source newsletter came back on another day, "
        "against 2% of the others"
    )


def test_most_people_are_compared_with_the_others_not_with_everybody(engagement):
    """32% of everybody came back: it is close to the 30%, and it is not in the sentence."""
    groups = [("google", 900, 450, 270), ("newsletter", 50, 25, 25), (None, 50, 25, 25)]
    assert engagement(groups).title == (
        "30% of people with utm source google came back on another day, "
        "against 50% of the others"
    )


def test_nobody_may_know_who_sets_themselves_apart(engagement):
    groups = [("google", 400, 230, 20), (None, 300, 30, 15), ("bing", 300, 180, 15)]
    assert engagement(groups).title == (
        "90% of people with no known utm source did more than one thing, "
        "against 41% of the others"
    )


def test_of_two_groups_the_one_that_does_more_is_told(engagement):
    groups = [("Home", 700, 490, 35), ("Sign up", 300, 30, 180)]
    assert engagement(groups, by="event_name").title == (
        "60% of people who start with “Sign up” came back on another day, "
        "against 5% of the others"
    )


@pytest.mark.parametrize(
    ("google", "newsletter"),
    [
        pytest.param(
            (100_000, 53_000, 5_000), (100_000, 50_000, 5_000), id="only a bit more"
        ),
        pytest.param(
            (100_000, 57_000, 1_000), (100_000, 57_000, 100), id="hardly ever, both"
        ),
        pytest.param((1_000, 570, 50), (60, 27, 5), id="chance can do it"),
    ],
)
def test_groups_that_do_about_as_much(engagement, google, newsletter):
    said = engagement([("google", *google), ("newsletter", *newsletter)])
    assert said.title == "People do about as much whatever their utm source"


@pytest.mark.parametrize(
    ("groups", "title"),
    [
        (
            [("google", 51, 46, 2), ("bing", 9, 0, 9)],
            "Too few people to compare by plan",
        ),
        # An amount: each one has its own.
        (
            [(f"{n}.99", 2, 1, 1) for n in range(40)],
            "Too few people to compare by plan",
        ),
        (
            [(f"plan {n}", 4_000, 2_000, 1_000) for n in range(25)],
            "Every plan has less than 5% of the people",
        ),
        (
            [("Free", 1_000, 570, 50), ("Pro", 40, 0, 40)],
            "Almost everybody has the same plan: Free",
        ),
        (
            [(None, 1_000, 570, 50), ("Pro", 40, 0, 40)],
            "The first event of almost everybody has no plan",
        ),
    ],
)
def test_nothing_is_said_of_groups_that_were_not_compared(engagement, groups, title):
    assert engagement(groups, by="plan").title == title


@pytest.mark.parametrize(
    ("value", "title"),
    [
        (None, "The first event of people has no plan"),
        ("Free", "Everybody has the same plan: Free"),
    ],
)
def test_a_single_group_is_no_answer(engagement, value, title):
    assert engagement([(value, 500, 100, 20)], by="plan").title == title


def test_the_small_groups_are_counted_together(answer):
    said = answer("engagement", [("google", 60, 30, 6, 3, 80, 40, 8)], by="utm_source")
    assert said.has_rest
    assert said.rows[-1] == ["2 others", 20, 10, 8, 2, 0.5, 0.1]


@pytest.fixture
def hours(answer):
    return lambda rows, event=None, day=None: answer(
        "hours", rows, event=event, day=day
    )


def weeks(people: Callable[[int, int], float], count: int = 4) -> list[tuple]:
    """Whole weeks: this many people each day of the week, 0 is Sunday, at each hour."""
    monday, later = date(2026, 1, 5), timedelta(weeks=count - 1)
    first = [monday + timedelta((day - 1) % 7) for day in range(7)]
    return [
        (day, hour, count * people(day, hour), first[day], first[day] + later)
        for day in range(7)
        for hour in range(24)
    ]


@pytest.mark.parametrize(
    ("people", "title"),
    [
        ({18: 30, 4: 2}, "18:00 is the busiest hour, 04:00 the quietest"),
        ({18: 30}, "18:00 is the busiest hour"),
        ({4: 2}, "04:00 is the quietest hour"),
        ({3: 0, 4: 0}, "Nobody comes from 03:00 to 05:00"),
        (
            {18: 30, 4: 0},
            "18:00 is the busiest hour, and nobody comes from 04:00 to 05:00",
        ),
        ({18: 12, 4: 8}, "No hour stands out"),
    ],
)
def test_the_hours_that_stand_out(hours, people, title):
    """At any other hour, 10 people come."""
    assert hours(weeks(lambda _, hour: people.get(hour, 10))).title == title


def test_the_people_of_an_average_day(hours):
    said = hours(weeks(lambda _, hour: {18: 30, 4: 2}.get(hour, 10)))
    assert said.detail == (
        f"On average, 30 people a day at 18:00 and 2 people a day at 04:00. {UTC}"
    )
    assert said.rows[18] == ["18:00", *8 * [30]]


@pytest.mark.parametrize(
    ("event", "nobody"),
    [
        (None, "nobody comes"),
        ("buy", "nobody does “buy”"),
        ("/faq", "nobody sees /faq"),
    ],
)
def test_the_night_of_a_shop_that_closes(hours, event, nobody):
    said = hours(weeks(lambda _, hour: 20 if 9 <= hour < 18 else 0), event)
    assert said.title == f"09:00 is the busiest hour, and {nobody} from 18:00 to 09:00"
    assert said.detail == f"On average, 20 people a day at 09:00. {UTC}"


@pytest.mark.parametrize(
    ("days", "people", "title", "detail"),
    [
        ([6, 0], 2, "The weekend is quiet", "The weekend is 80% quieter than"),
        ([0], 2, "Sundays are quiet", "Sundays are 80% quieter than"),
        ([1, 2], 2, "Mondays and Tuesdays are quiet", "Mondays and Tuesdays are 80%"),
        ([6, 0], 0, "Nobody comes on the weekend", UTC),
        ([0], 0, "Nobody comes on Sundays", UTC),
        ([0], 8, "No hour stands out", UTC),  # nobody would see it
    ],
)
def test_the_days_that_are_quiet(hours, days, people, title, detail):
    said = hours(weeks(lambda day, _: people if day in days else 10))
    assert said.title == title
    assert said.detail.split(". ", 1)[1].startswith(detail)


@pytest.mark.parametrize(
    ("people", "title"),
    [
        ({9: 20, 10: 20, 11: 0, 12: 20}, "Nobody comes from 11:00 to 12:00"),
        ({9: 4, 10: 1, 11: 1, 12: 1}, "No hour stands out"),  # chance can do that
    ],
)
def test_the_first_day_of_a_warehouse(hours, people, title):
    """It has a few hours. The others are not known: they are not empty."""
    today = date(2026, 1, 5)
    said = hours([(1, hour, number, today, today) for hour, number in people.items()])
    assert said.title == title
    assert said.rows[8] == ["08:00", *8 * [None]]


def test_a_job_that_runs_once_a_day_says_nothing_of_the_night(hours):
    said = hours(weeks(lambda _, hour: 20 if hour == 9 else 0))
    assert said.title == "09:00 is the busiest hour"


def test_a_busy_hour_and_a_quiet_day(hours):
    said = hours(weeks(lambda day, hour: 0 if day == 0 else 30 if hour == 18 else 10))
    assert said.title == "18:00 is the busiest hour, and nobody comes on Sundays"


def test_two_sundays_are_too_few_to_say_what_a_sunday_is_like(hours):
    empty_sundays = weeks(lambda day, _: 0 if day == 0 else 10, count=2)
    assert hours(empty_sundays).title == "No hour stands out"


@pytest.mark.parametrize(
    ("people", "said"),
    [
        ({10: 30, 3: 2}, "10:00 is the busiest hour, 03:00 the quietest"),
        (
            {10: 30, 3: 0},
            "10:00 is the busiest hour, and nobody comes from 03:00 to 04:00",
        ),
        ({}, "no hour stands out"),
    ],
)
def test_the_answer_is_about_the_day_that_is_looked_at(hours, people, said):
    """At any other hour of a Sunday, 10 people come. On the other days, 18:00 is busy."""
    week = weeks(lambda day, hour: (people if day == 0 else {18: 90}).get(hour, 10))
    assert hours(week, day="Sunday").title == f"On Sundays, {said}"
    assert hours(week, day="Monday").title == "On Mondays, 18:00 is the busiest hour"
    assert hours(week, day="Sunday").rows == hours(week).rows


def test_the_people_of_a_sunday(hours):
    week = weeks(lambda day, hour: {(0, 9): 6, (0, 10): 2}.get((day, hour), 0.25))
    assert hours(week, day="Sunday").detail == (
        "On average, 6 people on a Sunday at 09:00 and 1 person every 4 Sundays at "
        f"00:00. {UTC}"
    )


@pytest.mark.parametrize(
    ("event", "nobody"), [(None, "nobody comes"), ("buy", "nobody does “buy”")]
)
def test_a_day_without_anybody(hours, event, nobody):
    week = weeks(lambda day, _: 0 if day == 0 else 10)
    assert hours(week, event, day="Sunday").title == f"On Sundays, {nobody}"


def test_a_quiet_day_is_next_to_the_other_ones(hours):
    week = weeks(lambda day, _: 2 if day == 0 else 10)
    said = hours(week, day="Sunday")
    assert said.title == "On Sundays, no hour stands out"
    assert "Sundays are 80% quieter than the other days" in said.detail
    assert "quieter" not in hours(week, day="Monday").detail


@pytest.mark.parametrize(
    ("count", "when"), [(1, "On this Sunday"), (2, "On these 2 Sundays")]
)
def test_a_few_sundays_are_not_all_of_them(hours, count, when):
    week = weeks(lambda _, hour: 30 if hour == 18 else 10, count)
    assert hours(week, day="Sunday").title == f"{when}, 18:00 is the busiest hour"


def test_a_sunday_ends_at_midnight(hours):
    """Nobody comes at 23:00 on Sundays, but many people do on Mondays at 00:00."""
    week = weeks(lambda day, hour: 0 if day == 0 and not 6 <= hour < 23 else 20)
    title = "On Sundays, nobody comes from 00:00 to 06:00"
    assert hours(week, day="Sunday").title == title


def test_one_visit_says_nothing_of_the_sundays(hours):
    office = weeks(lambda day, hour: 12 if day in range(1, 6) and 8 < hour < 18 else 0)
    visit = [(0, 11, 1, date(2026, 1, 11), date(2026, 2, 1))]
    said = hours([one for one in office if one[:2] != (0, 11)] + visit, day="Sunday")
    assert said.title == "On Sundays, no hour stands out"
    assert said.detail.startswith("On average, 1 person every 4 Sundays at 11:00. ")


def test_nothing_happened_on_a_sunday(hours):
    """The period can have some: the last event of all is on the Friday before."""
    monday = [one for one in weeks(lambda *_: 10, count=1) if one[0] == 1]
    said = hours(monday, day="Sunday")
    title = "There is no event on a Sunday in this period"
    assert (said.title, len(said.rows)) == (title, 24)


def test_the_dates_that_have_no_time(hours):
    only_days = [(1, -1, 500, date(2026, 1, 5), date(2026, 1, 26))]
    said = hours(only_days + weeks(lambda *_: 5)).detail
    assert "13% of the dates have no time: they do not count." in said
    assert hours(only_days).title == "These events have a day, but no time"

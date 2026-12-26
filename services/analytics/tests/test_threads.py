"""What is worth saying about some people, and what goes without saying."""

from unittest.mock import Mock

import pytest

from services.analytics.threads.findings import Counted, best_of, can_compare
from services.analytics.threads.properties import main_properties
from services.analytics.threads.stitches import (
    Behind,
    Came,
    Did,
    Is,
    Often,
    Returned,
    Stopped,
)

DEMO = Did(did="demo")
FRANCE = Is(**{"is": "country", "value": "FR"})
NOVEMBER = Came(**{"from": "2026-11-01", "to": "2026-11-30"})
FROM_GOOGLE = Behind(
    analysis="sources", count="New people", row="google", words={"by": "source"}
)
THREE_WEEKS = Behind(analysis="habits", count="People", row="3", unit="week")


def said(split, rows: dict, people=100, others=200, **about) -> str | None:
    """The value that stands out, among ``{value: (people, others)}``."""
    counted = [Counted(value or None, *counts) for value, counts in rows.items()]
    _, best = best_of(counted, people, others, split, **about)
    return (best.value or "unknown") if best else None


def test_it_is_what_these_people_have_and_the_others_have_not():
    rows = {"US": (40, 80), "IS": (30, 2), "FR": (10, 20)}
    assert said(NOVEMBER, rows) == "IS"


@pytest.mark.parametrize(
    "rows",
    [
        {"IS": (4, 0), "US": (96, 200)},  # not many people
        {"IS": (12, 10), "US": (88, 190)},  # not much more often
    ],
)
def test_a_small_difference_is_not_said(rows):
    assert said(NOVEMBER, rows) is None


def test_a_difference_that_chance_can_make_is_not_said():
    assert said(NOVEMBER, {"IS": (5, 1), "US": (15, 14)}, 20, 15) is None


def test_without_anybody_else_nothing_stands_out():
    assert said(NOVEMBER, {"IS": (90, 0)}, others=0) is None


def test_a_step_says_already_what_all_its_people_have():
    """Every event "demo" is on the demo's own address."""
    rows = {"demo.example.com": (100, 6), "example.com": (60, 190)}
    assert said(DEMO, rows, category="other") is None


def test_an_analysis_says_already_what_all_its_people_did():
    """Who did it during three weeks, or before signing up: they did it."""
    rows = {"Export": (100, 20), "Invite": (60, 30)}
    assert said(THREE_WEEKS, rows, kind="events") == "Invite"


@pytest.mark.parametrize(
    "busy", [DEMO, Returned(returned=True), Often(days=7), THREE_WEEKS]
)
def test_people_who_do_more_have_more_of_everything(busy):
    """They see more pages, and come in more weeks. It says nothing of who they are."""
    rows = {"/demo": (90, 2), "/trends": (80, 0), "/funnel": (70, 0), "/": (90, 180)}
    assert said(busy, rows, category="other") is None
    assert said(busy, rows, kind="time") is None
    assert said(NOVEMBER, rows, category="other") == "/demo"


def test_what_people_who_come_back_do_is_worth_saying():
    rows = {"invite": (80, 20), "search": (90, 100), "home": (100, 200)}
    assert said(Returned(returned=True), rows, kind="events") == "invite"


def test_what_only_these_people_can_have_is_not_a_difference():
    """Only a purchase has a means of payment. The others have none at all."""
    assert said(DEMO, {"card": (70, 0), "cash": (20, 0), None: (10, 200)}) is None


def test_a_rare_thing_says_more_than_a_common_one():
    """18% against 4% is a surprise, 82% against 67% is not."""
    rows = {None: (82, 134), "github.com": (18, 8)}
    assert said(NOVEMBER, rows, category="marketing") == "github.com"


def test_unknown_is_only_said_of_where_people_come_from():
    rows = {None: (90, 100), "github.com": (10, 100)}
    assert said(NOVEMBER, rows, category="geography") is None
    assert said(NOVEMBER, rows, category="marketing") == "unknown"


def test_the_end_of_a_path_is_said_when_many_people_stop():
    stopped, went_on = Counted("", 40, None, ends=True), Counted("trends", 60, None)
    assert best_of([went_on, stopped], 100, 200, DEMO) == (0.4, stopped)
    few = Counted("", 20, None, ends=True)
    assert best_of([went_on, few], 100, 200, DEMO) == (0, None)


@pytest.mark.parametrize("split", [Stopped(stopped=True), Returned(returned=True)])
def test_the_other_choices_can_be_compared_too(split):
    assert said(split, {"US": (56, 40), "FR": (10, 20)}, category="geography") == "US"


KINDS = {
    "page": "other",
    "os": "device",
    "country": "geography",
    "plan": "other",
    "source": "marketing",
    "email": "user",
}


LINUX = Is(**{"is": "os", "value": "Linux"})
FREE = Is(**{"is": "plan", "value": "free"})


@pytest.mark.parametrize(
    ("choice", "look", "is_worth_it"),
    [
        (LINUX, {"kind": "property", "of": "country"}, True),
        # Without Linux, each other system has a larger share, and Firefox a smaller one.
        (LINUX, {"kind": "property", "of": "os"}, False),
        (LINUX, {"kind": "property", "of": "browser"}, False),
        # Nobody has said what these two are about: they can be about anything.
        (FREE, {"kind": "property", "of": "page"}, True),
        (LINUX, {"kind": "events"}, True),
        # A month has its own days, and less of them to come back.
        (NOVEMBER, {"kind": "time"}, False),
        (NOVEMBER, {"kind": "returned"}, False),
        (NOVEMBER, {"kind": "events"}, True),
        (NOVEMBER, {"kind": "property", "of": "country"}, True),
        # It has its own version of the application too: this says when, not who.
        (NOVEMBER, {"kind": "property", "of": "app_version"}, False),
        (LINUX, {"kind": "property", "of": "app_version"}, True),
        # An analysis is about the properties and the days of its question.
        (FROM_GOOGLE, {"kind": "property", "of": "source"}, False),
        (FROM_GOOGLE, {"kind": "property", "of": "country"}, True),
        (FROM_GOOGLE, {"kind": "time"}, True),
        (THREE_WEEKS, {"kind": "time"}, False),
        (THREE_WEEKS, {"kind": "returned"}, False),
        (THREE_WEEKS, {"kind": "events"}, True),
    ],
)
def test_a_choice_makes_differences_that_say_nothing(choice, look, is_worth_it):
    kinds = {**KINDS, "browser": "device"}
    assert can_compare([choice], kinds, **look) is is_worth_it


@pytest.mark.parametrize(
    ("filters", "names"),
    [
        (["page", "os", "country"], ["country", "os", "page"]),
        ([], ["country", "source", "os"]),
        (list(KINDS), ["country", "source", "os", "email", "page"]),
    ],
)
def test_it_looks_first_at_who_people_are(filters, names):
    known = [{"id": f"id-{n}", "name": n, "category": KINDS[n]} for n in KINDS]
    db = Mock()
    db.get_custom_properties.return_value = known
    db.get_filter_exprs.return_value = {f"id-{name}": "sql" for name in filters}
    assert main_properties(db) == names

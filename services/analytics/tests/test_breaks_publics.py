"""A number that moves for everybody because others come, while nobody changes."""

from dataclasses import asdict

import pytest

from services.analytics.breaks.checks import Part, Parts, Tries
from services.analytics.breaks.publics import More, who_comes_more
from services.analytics.breaks.weeks import WEEK

Value = tuple[str, str | None]
Values = dict[Value, tuple[tuple[int, int], tuple[int, int]]]
FREE: Value = ("delivery", "free")
PAID: Value = ("delivery", "paid")
FRANCE: Value = ("country", "FR")
SINGAPORE: Value = ("country", "SG")
OLD: Value = ("version", "5.4")
NEW: Value = ("version", "6.0")


def explained(values: Values, *, weeks: int = 4, up: bool = False) -> More | None:
    """How many times each one started it and ended it, in the four weeks before a day,
    and in the ``weeks`` that follow."""
    parts = {
        value: Part(Tries(*before), Tries(*since), lately=before[0])
        for value, (before, since) in values.items()
    }
    return who_comes_more(parts, weeks * WEEK, up=up)


def test_more_people_come_who_end_it_less():
    """Free delivery now asks for a larger cart. Neither has changed."""
    found = explained({FREE: ((600, 480), (300, 240)), PAID: ((400, 200), (700, 350))})
    assert found and asdict(found) == {
        "group": PAID,
        "part": 0.7,
        "part_before": 0.4,
        "share": 0.5,
        "share_before": 0.5,
        "elsewhere": 0.8,
        "explains": pytest.approx(1),
    }


@pytest.mark.parametrize("before", [(0, 0), (5, 3)])
def test_nobody_like_them_came_before(before):
    """Or a few: they do not say how often such people end it."""
    robots = {FRANCE: ((1000, 500), (850, 425)), SINGAPORE: (before, (150, 0))}
    found = explained(robots)
    assert found and found.group == SINGAPORE
    assert (found.share, found.share_before) == (0, None)


def test_a_few_people_already_came_from_there():
    """Two people in a hundred lived there. The robots who come do not make them change."""
    values: Values = {
        FRANCE: ((980, 490), (780, 390)),
        SINGAPORE: ((20, 10), (220, 8)),
    }
    found = explained(values)
    assert found and (found.group, found.share_before) == (SINGAPORE, 0.5)


def test_the_others_no_longer_come():
    """Nobody has free delivery any more: they are compared with those who had it."""
    found = explained({FREE: ((630, 510), (0, 0)), PAID: ((370, 170), (1000, 450))})
    assert found and (found.group, found.part) == (PAID, 1)
    assert found.elsewhere == pytest.approx(510 / 630)


def test_the_smallest_group_says_best_who_they_are():
    """The robots have Linux, and so do a few people. Both explain it all."""
    linux, windows = ("browser", "Linux"), ("browser", "Windows")
    found = explained(
        {
            windows: ((990, 500), (830, 425)),
            linux: ((10, 0), (170, 0)),
            FRANCE: ((1000, 500), (850, 425)),
            SINGAPORE: ((0, 0), (150, 0)),
        }
    )
    assert found and found.group == SINGAPORE


@pytest.mark.parametrize(
    ("free", "paid"),
    [
        pytest.param(((63, 51), (32, 26)), ((37, 17), (68, 27)), id="by chance"),
        pytest.param(
            ((63_000, 51_000), (32_000, 26_000)),
            ((37_000, 17_000), (68_000, 29_900)),
            id="hardly",
        ),
    ],
)
def test_they_have_not_changed(free, paid):
    """They end it a bit less than they did: nobody can tell, or it says nothing."""
    found = explained({FREE: free, PAID: paid})
    assert found and found.group == PAID


def test_nothing_is_written_for_most_people():
    """Most of them come directly. One in five came from a place that is known."""
    letter, ads = ("source", "Letter"), ("source", "Ads")
    values: Values = {
        ("source", None): ((800, 400), (400, 200)),
        letter: ((200, 100), (100, 50)),
        ads: ((0, 0), (500, 50)),
    }
    found = explained(values)
    assert found and (found.group, found.elsewhere) == (ads, 0.5)


def test_more_people_come_who_end_it_more():
    versions = {OLD: ((980, 176), (200, 36)), NEW: ((20, 5), (800, 216))}
    found = explained(versions, up=True)
    assert found and (found.group, found.share, found.elsewhere) == (NEW, 0.27, 0.18)
    assert explained(versions) is None


@pytest.mark.parametrize(
    "values",
    [
        # Most of the fall still comes from their part.
        pytest.param(
            {FREE: ((630, 510), (320, 268)), PAID: ((370, 222), (680, 306))},
            id="they end it less than they did",
        ),
        pytest.param(
            {FREE: ((630, 540), (320, 240)), PAID: ((370, 60), (680, 116))},
            id="so do the others",
        ),
        pytest.param(
            {FREE: ((630, 510), (640, 420)), PAID: ((370, 170), (360, 165))},
            id="they are not more",
        ),
        pytest.param(
            {FREE: ((630, 510), (320, 260)), PAID: ((370, 250), (680, 460))},
            id="they end it nearly as often",
        ),
        pytest.param(
            {FRANCE: ((30, 30), (60, 60)), SINGAPORE: ((0, 0), (940, 150))},
            id="another activity starts",
        ),
        pytest.param(
            {FRANCE: ((200, 100), (88, 44)), SINGAPORE: ((0, 0), (12, 0))},
            id="a few of them come",
        ),
        pytest.param(
            {FRANCE: ((1000, 500), (850, 425)), ("country", None): ((0, 0), (150, 0))},
            id="nobody knows who they are",
        ),
        pytest.param(
            {FREE: ((600, 480), (500, 440)), PAID: ((400, 160), (500, 200))},
            id="as many people end it",
        ),
        pytest.param(
            {FREE: ((15, 12), (100, 80)), PAID: ((15, 7), (200, 90))},
            id="too few of the others came before",
        ),
        # Everybody orders less since a version, which says how they pay.
        pytest.param(
            {
                ("payment", None): ((1000, 700), (0, 0)),
                ("payment", "card"): ((0, 0), (500, 350)),
                ("payment", "transfer"): ((0, 0), (500, 150)),
            },
            id="nobody had a name before",
        ),
        # "ios" is now "iOS", and everybody pays a bit less.
        pytest.param(
            {
                ("os", "android"): ((500, 250), (500, 212)),
                ("os", "ios"): ((500, 125), (0, 0)),
                ("os", "iOS"): ((0, 0), (500, 106)),
            },
            id="they have another name",
        ),
    ],
)
def test_it_accuses_nobody(values):
    assert explained(values) is None


def test_they_only_explain_a_part_of_it():
    """A few people say little: nobody knows whether the others have changed."""
    values = {FRANCE: ((60, 48), (54, 38)), SINGAPORE: ((0, 0), (20, 9))}
    assert explained(values) is None


@pytest.mark.parametrize("ads", [(500, 225), (550, 250)])
def test_only_the_others_no_longer_come(ads):
    """A letter stops. As many people as before come from the ads: they do not make it."""
    letter = (1000, 900), (0, 0)
    values: Values = {
        ("source", "Letter"): letter,
        ("source", "Ads"): ((1000, 450), ads),
    }
    assert explained(values, weeks=2) is None
    # In a single week, it would be twice as many people.
    found = explained(values, weeks=1)
    assert found and found.group == ("source", "Ads")


def test_what_grew_for_months_did_not_grow_that_day():
    """Three times more people come from the ads than last winter, and no more since."""
    ads = Part(Tries(2000, 900), Tries(1000, 450), lately=1000)
    letter = Part(Tries(2000, 1800), Tries(0, 0), lately=1000)
    parts: Parts = {("source", "Ads"): ads, ("source", "Letter"): letter}
    assert who_comes_more(parts, 4 * WEEK) is None


@pytest.mark.parametrize("names", [("os", "device"), ("device", "os")])
def test_the_same_people_have_the_same_name_each_time(names):
    """A phone is always an iPhone here. The rows of a query come in any order."""
    phone, computer = ((0, 0), (500, 50)), ((1000, 500), (1000, 500))
    values: Values = {}
    for name in names:
        values |= {(name, "Phone"): phone, (name, "Computer"): computer}
    found = explained(values)
    assert found and found.group == ("device", "Phone")


def test_nobody_can_be_compared():
    assert explained({}) is None

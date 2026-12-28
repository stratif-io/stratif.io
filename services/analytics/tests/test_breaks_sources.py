"""A place where people came from every week, and from where they no longer come."""

import pytest

from services.analytics.breaks.sources import (
    From,
    Gain,
    Stop,
    stops_at,
    together,
    who_gains,
)


@pytest.mark.parametrize(
    ("people", "week"),
    [
        pytest.param([40] * 9 + [2] * 3, 9, id="since three weeks"),
        pytest.param([40] * 9 + [15, 2, 2, 2], 9, id="since the middle of a week"),
        pytest.param([40] * 9 + [0] * 2, None, id="a school is closed"),
        pytest.param([40] * 9 + [15, 2, 2], None, id="only two of them are whole"),
        pytest.param([40] * 7 + [2] * 5, None, id="nobody knows what is usual"),
        pytest.param([16] * 9 + [0] * 3, None, id="only a few people"),
        pytest.param([40] * 9 + [12] * 3, None, id="some still come"),
        pytest.param([40] * 9 + [2, 2, 30], None, id="they are back"),
        pytest.param([40, 5] * 5 + [2] * 3, None, id="not every week"),
        pytest.param([0] * 6 + [40] * 4 + [2] * 3, None, id="a campaign is over"),
    ],
)
def test_a_source_stops(people, week):
    assert stops_at(people, others=[100] * len(people)) == week


def test_nobody_comes_any_more_from_anywhere():
    """A holiday, or the events are no longer sent."""
    people = [40] * 9 + [2] * 3
    assert stops_at(people, others=[100] * 9 + [40] * 3) is None


@pytest.mark.parametrize(
    ("direct", "gained"),
    [
        pytest.param([100, 104] * 4 + [140] * 3, 38, id="as many"),
        pytest.param([100, 104] * 4 + [140] * 3 + [400] * 3, 38, id="then many"),
        pytest.param([100, 104] * 4 + [112] * 3, None, id="only a few more"),
        pytest.param([100, 104] * 4 + [300] * 3, None, id="many more"),
        pytest.param([80, 140] * 4 + [150] * 3, None, id="it always moves as much"),
    ],
)
def test_they_come_from_somewhere_else(direct, gained):
    people: From = {
        ("source", "Ads"): [40] * 8 + [0] * 6,
        ("source", "Direct"): direct,
        ("source", "Newsletter"): [20] * 14,
        ("country", "FR"): [100] * 8 + [140] * 6,
    }
    found = who_gains(people, "source", lost=[40], week=8, whole=8)
    assert found == (Gain(("source", "Direct"), gained) if gained else None)


def test_one_of_two_places_has_another_name():
    """A partner leaves the same week: nobody has as many people as both of them had."""
    people: From = {
        ("source", "Google Ads"): [120] * 8 + [0] * 4,
        ("source", "Partner"): [100] * 8 + [0] * 4,
        ("source", "google_ads"): [0] * 8 + [120] * 4,
    }
    found = who_gains(people, "source", lost=[220, 120], week=8, whole=8)
    assert found == Gain(("source", "google_ads"), 120)
    assert who_gains(people, "source", lost=[220], week=8, whole=8) is None


@pytest.mark.parametrize("names", [("Direct", "Email"), ("Email", "Direct")])
def test_two_places_gain_as_many(names):
    """The rows of a query come in any order."""
    people: From = {("source", name): [20] * 8 + [60] * 4 for name in names}
    found = who_gains(people, "source", lost=[40], week=8, whole=8)
    assert found == Gain(("source", "Direct"), 40)


def test_the_same_people_are_told_once():
    """They were "google" here, and "cpc" there. Another place stopped weeks before."""
    ads, video = Stop(("source", "Ads"), 9, 35), Stop(("source", "Video"), 10, 30)
    cpc, old = Stop(("medium", "cpc"), 9, 35), Stop(("source", "Old"), 7, 90)
    assert together([video, cpc, old, ads]) == [[old], [ads, video]]

"""Which events make a way, from how many people do one before the other."""

import pytest

from services.analytics.services.first_steps import way_through


def seen(events: dict[str, tuple[int, int]], before: dict[tuple[str, str], int]):
    """The rows of the query: each event with itself, then the pairs."""
    alone = [(name, name, people, times) for name, (people, times) in events.items()]
    return alone + [(*pair, people, people) for pair, people in before.items()]


def test_a_way_starts_with_what_most_people_do_once():
    """What they do every day marks no progress."""
    events = {"open": (980, 17_000), "sign up": (1300, 1300), "pay": (210, 210)}
    before = {("sign up", "open"): 980, ("open", "pay"): 200, ("sign up", "pay"): 210}
    assert way_through(seen(events, before)) == ["sign up", "open", "pay"]


def test_what_most_people_do_first_comes_first():
    """Fewer people are enrolled than hand in their work, but it comes before."""
    events = {"hand in": (869, 900), "enrol": (559, 559)}
    before = {("enrol", "hand in"): 425, ("hand in", "enrol"): 12}
    assert way_through(seen(events, before)) == ["enrol", "hand in"]


def test_what_almost_nobody_does_is_no_step():
    """Twelve visitors read the terms, all of them before anything else."""
    events = {"terms": (12, 12), "home": (766, 1000), "sign up": (92, 95)}
    before = {("terms", "home"): 12, ("home", "sign up"): 91}
    assert way_through(seen(events, before)) == ["home", "sign up"]


@pytest.mark.parametrize(
    "undone",
    [
        "subscription_cancelled",
        "Refund issued",
        "payment-failed",
        "signedOut",
        "Résilié",
    ],
)
def test_to_undo_something_is_nowhere_to_lead_people(undone):
    """Nobody wants more people to go all the way to a cancellation."""
    events = {"sign up": (900, 900), "subscribe": (300, 300), undone: (120, 120)}
    before = {("sign up", "subscribe"): 300, ("subscribe", undone): 120}
    before[("sign up", undone)] = 120
    assert way_through(seen(events, before)) == ["sign up", "subscribe"]


def test_what_failed_is_a_step_when_there_is_nothing_else():
    events = {"upload": (900, 900), "upload failed": (120, 120)}
    before = {("upload", "upload failed"): 120}
    assert way_through(seen(events, before)) == ["upload", "upload failed"]


def test_an_order_is_a_step_even_when_few_visitors_buy():
    """Three visitors in a hundred, but a third of those who fill a cart."""
    events = {"visit": (10_000, 15_000), "cart": (900, 1300), "order": (300, 330)}
    before = {("visit", "cart"): 900, ("cart", "order"): 300, ("visit", "order"): 300}
    assert way_through(seen(events, before)) == ["visit", "cart", "order"]


def test_there_is_a_way_when_nothing_is_done_only_once():
    """In a game they do everything every day, and few of them buy a booster."""
    events = {"open": (900, 9000), "play": (800, 7000), "booster": (30, 63)}
    before = {("open", "play"): 800, ("open", "booster"): 30, ("play", "booster"): 30}
    assert way_through(seen(events, before)) == ["open", "play"]


def test_what_always_follows_is_no_step():
    """Each order has its invoice: nobody can be lost there, and nothing is learnt."""
    events = {
        **{"product viewed": (5200, 12_000), "cart started": (600, 740)},
        **{"order confirmed": (540, 800), "invoice issued": (536, 780)},
    }
    before = {
        **{
            ("product viewed", "cart started"): 300,
            ("cart started", "order confirmed"): 350,
        },
        **{
            ("product viewed", "order confirmed"): 165,
            ("product viewed", "invoice issued"): 164,
        },
        **{
            ("cart started", "invoice issued"): 348,
            ("order confirmed", "invoice issued"): 536,
        },
    }
    assert way_through(seen(events, before)) == [
        "product viewed",
        "cart started",
        "order confirmed",
    ]


def test_what_always_follows_is_better_than_no_way():
    events = {"order": (300, 300), "invoice": (300, 300)}
    before = {("order", "invoice"): 300}
    assert way_through(seen(events, before)) == ["order", "invoice"]


def test_what_always_follows_is_a_step_when_there_are_only_two():
    """Everybody who opens the game plays: it still says what they do before they buy."""
    events = {"open": (900, 9000), "play": (890, 8000), "buy": (250, 600)}
    before = {("open", "play"): 890, ("open", "buy"): 250, ("play", "buy"): 250}
    assert way_through(seen(events, before)) == ["open", "play", "buy"]


def test_two_events_that_nobody_does_one_after_the_other_make_no_way():
    events = {"open": (500, 5000), "close": (400, 400)}
    assert way_through(seen(events, {})) == []


def test_four_steps_are_enough():
    names = ["a", "b", "c", "d", "e"]
    events = {name: (100 - i, 100 - i) for i, name in enumerate(names)}
    before = {(a, b): 50 for i, a in enumerate(names) for b in names[i + 1 :]}
    assert way_through(seen(events, before)) == ["a", "b", "c", "d"]

"""From a scenario to events."""

from collections import Counter, defaultdict
from datetime import UTC, date, datetime

from services.event_simulator.engine import generate
from services.event_simulator.stories import load_scenario

FAITHFUL = "invites=0&leave=0&activity=1&weekend=1&moments="


def events(link=FAITHFUL, seed=1, days=10, users=300):
    scenario = load_scenario("online_store", link)
    today = date(2026, 3, 11)
    batches = generate(scenario, "shopping", users, days, seed, today)
    return [event for batch in batches for event in batch]


def test_the_same_seed_gives_the_same_events():
    assert events() == events()
    assert events(seed=2) != events()


def test_events_stop_yesterday():
    days = [event[2].date() for event in events()]
    assert (min(days), max(days)) == (date(2026, 3, 1), date(2026, 3, 10))


def test_an_active_user_has_events_on_every_one_of_their_days():
    """Whatever their time zone: days are counted in UTC."""
    seen = defaultdict(set)
    for user, _, when, *_ in events():
        seen[user].add(when.date())
    expected = {(date(2026, 3, 11) - min(days)).days for days in seen.values()}
    assert {len(days) for days in seen.values()} == expected
    assert all(
        len(days) == (date(2026, 3, 11) - min(days)).days for days in seen.values()
    )


def test_a_user_is_returning_from_the_second_day_on():
    first = {}
    for user, _, when, properties, *_ in events():
        joined = first.setdefault(user, when.date())
        assert properties["is_returning_user"] == (when.date() > joined)


def test_people_use_all_kinds_of_devices():
    devices = Counter(event[6]["device_type"] for event in events())
    assert set(devices) == {"Desktop", "Mobile", "Tablet"}


def test_an_event_says_who_when_and_where():
    user, name, when, properties, server, traits, context = events()[0]
    assert name == "PageView"
    assert when.tzinfo == UTC and isinstance(when, datetime)
    assert properties["session_id"].startswith(user)
    assert server.startswith("server.")
    assert "@" in traits["email"]
    assert set(context) == {
        "country",
        "city",
        "timezone",
        "device_type",
        "browser",
        "os",
        "screen_resolution",
        "referrer",
    }

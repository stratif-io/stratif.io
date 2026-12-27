"""What the search of breaks must not let people believe."""

import json
from collections.abc import Callable, Iterator
from datetime import date, timedelta
from typing import NamedTuple

import pytest

from services.analytics.tests.engines.dataset import EventRow

WEEK = timedelta(days=7)
WEEKS, PEOPLE = 12, 40
CHANGE = 8  # the week when something happens, if anything does
CLIENTS = "Acme", "Globex", "Hooli", "Wonka"


class Cart(NamedTuple):
    """Somebody fills it, always on the same day of the week, and orders or not."""

    one: int
    is_ordered: bool
    who: dict[str, str] = {"platform": "Windows"}
    at: str = "10:00:00"


def often(one: int, week: int, in_ten: int) -> bool:
    return (one // 4 + week) % 10 < in_ten


def shop(week: int, linux: int = 9, windows: int = 9) -> Iterator[Cart]:
    """Everybody fills a cart each week, and orders nine times in ten."""
    for one in range(PEOPLE):
        is_linux = one % 8 == 0
        who = {
            "client": CLIENTS[one % 4],
            "platform": "Linux" if is_linux else "Windows",
        }
        yield Cart(one, often(one, week, linux if is_linux else windows), who)


# ── Nothing goes wrong ───────────────────────────────────────────────────────


def habit(week: int) -> Iterator[Cart]:
    return shop(week, linux=4)


def summer(week: int) -> Iterator[Cart]:
    return (cart for cart in shop(week) if week < CHANGE or cart.one % 8 >= 4)


def holiday(week: int) -> Iterator[Cart]:
    is_open = week < WEEKS - 2
    return (cart for cart in shop(week) if is_open or cart.who["client"] != "Acme")


def stubborn(week: int) -> Iterator[Cart]:
    yield from shop(week)
    if week >= CHANGE:
        for minute in range(60):
            yield Cart(1, False, {"client": "Globex"}, at=f"11:{minute:02}:00")


def once(week: int) -> Iterator[Cart]:
    """New people come each week, then one week in five. Nobody needs a second one."""
    for one in range(PEOPLE):
        yield Cart(100 * week + one, one % 10 < 6)
        for before in range(week):
            if (one + week) % 5 == 0:
                yield Cart(100 * before + one, False)


def campaign(week: int) -> Iterator[Cart]:
    yield from shop(week)
    if week >= CHANGE:
        yield from (Cart(100 + one, one % 10 == 0) for one in range(2 * PEOPLE))


def strangers(week: int) -> Iterator[Cart]:
    """The same, where nobody is known twice: many tools forget who came before."""
    return (cart._replace(one=cart.one + 200 * week) for cart in campaign(week))


def offer(week: int) -> Iterator[Cart]:
    """Those who order the most take it, and leave the others on the free plan."""
    for one in range(2 * PEOPLE):
        is_keen = one % 8 < 5
        is_paid = is_keen and (week >= CHANGE or one % 8 == 0)
        who = {"plan": "paid" if is_paid else "free"}
        yield Cart(one, often(one, week, 9 if is_keen else 2), who)


def twice(week: int) -> Iterator[Cart]:
    """The application says it twice, one second apart."""
    for cart in shop(week):
        if week >= CHANGE:
            yield cart._replace(is_ordered=False, at="09:59:59")
        yield cart


def late(week: int) -> Iterator[Cart]:
    """The orders are loaded five days after the carts."""
    for cart in shop(week):
        is_loaded = week < WEEKS - 1 or cart.one % 7 < 2
        yield cart._replace(is_ordered=cart.is_ordered and is_loaded)


def repaired(week: int) -> Iterator[Cart]:
    """Nobody could order for weeks. They do again, since three days."""
    for cart in shop(week):
        is_broken = week >= CHANGE and (week < WEEKS - 1 or cart.one % 7 < 4)
        yield cart._replace(is_ordered=cart.is_ordered and not is_broken)


# ── Something does ───────────────────────────────────────────────────────────


def everybody(week: int) -> Iterator[Cart]:
    """One in eight is on Linux, where nobody ever could order."""
    return shop(week, linux=0, windows=9 if week < CHANGE else 4)


def nobody_comes_twice(week: int) -> Iterator[Cart]:
    for cart in shop(week, windows=9 if week < CHANGE else 3):
        yield cart._replace(one=cart.one + 200 * week)


def departures(week: int) -> Iterator[Cart]:
    """Two clients out of eight leave. There were three of them in Belgium."""
    for one in range(2 * PEOPLE):
        client = one % 8
        if client > 1 or week < CHANGE:
            who = {
                "client": f"Client {client}",
                "country": "BE" if client < 3 else "FR",
            }
            yield Cart(one, often(one, week, 9), who)


Story = Callable[[int], Iterator[Cart]]
# Years apart: the end of one says nothing of another. The first one is as old as the
# application, and the others have an older event, months before them.
STARTS: dict[Story, date] = {
    story: date(1996 + 2 * at, 1, 3)
    for at, story in enumerate(
        [
            *(once, habit, summer, holiday, stubborn, campaign, strangers, offer),
            *(twice, late, repaired, everybody, nobody_comes_twice, departures),
        ]
    )
}


def events_of(story: Story) -> Iterator[EventRow]:
    for week in range(WEEKS):
        for one, is_ordered, who, at in story(week):
            day = STARTS[story] + week * WEEK + timedelta(one % 7)
            yield row(story, one, f"{day} {at}", "cart_filled", who)
            if is_ordered:
                yield row(story, one, f"{day} 10:05:00", "order_placed", who)


def row(story: Story, one: int, moment: str, event: str, who: dict) -> EventRow:
    return EventRow(
        user_id=f"buyer{STARTS[story].year}{one:04}",
        timestamp=moment,
        event_name=event,
        properties=json.dumps(who),
    )


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    events = [event for story in STARTS for event in events_of(story)]
    # A connection learns the names of the properties from its first events.
    names = "client", "country", "plan", "platform"
    events[0]["properties"] = json.dumps(dict.fromkeys(names, "Other"))
    # The last day that is known is not over: nobody reads it.
    today = f"{max(STARTS.values()) + WEEKS * WEEK} 09:00:00"
    events.append(row(everybody, 0, today, "cart_filled", {}))
    with connected("test_breaks_are_fair", events) as connection:
        yield connection


@pytest.fixture
def breaks(ask):
    def found(story: Story) -> list[dict]:
        last = STARTS[story] + WEEKS * WEEK - timedelta(days=1)
        return ask("breaks", end_date=str(last))["breaks"]

    return found


@pytest.mark.parametrize(
    "story",
    [
        pytest.param(habit, id="people on Linux never ordered as often"),
        pytest.param(summer, id="everybody comes less"),
        pytest.param(holiday, id="two weeks away are not a departure"),
        pytest.param(stubborn, id="one person fills sixty carts each week"),
        pytest.param(once, id="people order once, and come back to look"),
        pytest.param(campaign, id="new people come, who order less"),
        pytest.param(strangers, id="new people come, where nobody is known twice"),
        pytest.param(offer, id="the best customers move to another plan"),
        pytest.param(twice, id="each cart is sent twice"),
        pytest.param(late, id="the last orders are not loaded yet"),
        pytest.param(repaired, id="people order again since three days"),
    ],
)
def test_it_does_not_call_it_a_break(breaks, story):
    assert breaks(story) == []


def test_a_break_for_everybody_accuses_nobody(breaks):
    """Not even those who could order: one in eight is on Linux, where nobody ever did."""
    [found] = breaks(everybody)
    assert (found["group"], found["elsewhere"]) == ({}, None)
    assert found["from"] == str(STARTS[everybody] + CHANGE * WEEK)
    shares = found["share"], found["before"]
    assert shares == (pytest.approx(0.4 * 7 / 8), pytest.approx(0.9 * 7 / 8))


def test_a_break_is_told_where_nobody_comes_twice(breaks):
    """Nobody can be compared with their past: fewer orders are placed each week."""
    [found] = breaks(nobody_comes_twice)
    assert found["group"] == {"platform": "Windows"}
    assert found["from"] == str(STARTS[nobody_comes_twice] + CHANGE * WEEK)


def test_people_who_left_are_told_once(breaks):
    """Their country has lost them, and it says it all: neither client is told again."""
    [found] = breaks(departures)
    assert (found["kind"], found["group"]) == ("people", {"country": "BE"})
    assert (found["people"], found["gone"], found["elsewhere"]) == (30, 20, 0)


def test_people_who_have_no_property_are_compared_with_their_past(api, connected):
    events: list[EventRow] = [
        {**event, "properties": "{}"} for event in events_of(everybody)
    ]
    with connected("test_breaks_without_property", events) as connection:
        found = api.get("/api/breaks", params={"connection_id": connection}).json()
    assert [one["group"] for one in found["breaks"]] == [{}]

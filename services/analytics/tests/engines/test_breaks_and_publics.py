"""What moves for everybody: others come, or people come from somewhere else."""

import json
from collections.abc import Callable, Iterable, Iterator
from datetime import date, timedelta
from typing import NamedTuple

import pytest

from services.analytics.services import query_cache
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.engines.dataset import EventRow

DAY, WEEK = timedelta(days=1), timedelta(days=7)
WEEKS, CHANGE = 12, 8  # the week when something happens
# People have to come for so many weeks, before somebody that nobody has seen is new.
EARLIER = 8
BUYERS = 80
VISIT, CART = ("page_opened",), ("cart_filled",)
LOOK, ORDER = (*VISIT, "product_opened"), (*CART, "order_placed")


class Seen(NamedTuple):
    """Somebody who does some things, a minute apart, on a day of the week."""

    one: int
    day: int
    events: tuple[str, ...]
    who: dict[str, str]


def fill(one: int, week: int, in_ten: int, who: dict[str, str]) -> Seen:
    """They fill a cart, and order so many times out of ten."""
    is_ordered = (one // 8 + week) % 10 < in_ten
    return Seen(one, one % 7, ORDER if is_ordered else CART, who)


# ── What moves for everybody ─────────────────────────────────────────────────


def dearer(week: int) -> Iterator[Seen]:
    """Two carts out of eight had to pay their delivery, never the same. Now four do."""
    for one in range(BUYERS):
        is_paid = (one + week) % 8 < (2 if week < CHANGE else 4)
        who = {"delivery": "paid" if is_paid else "free", "plan": f"Plan {one % 3}"}
        yield fill(one, week, 1 if is_paid else 9, who)


def browsing(week: int) -> Iterator[Seen]:
    """Everybody looks at a product every other week, after an article of their own."""
    for one in range(100):
        who = {
            "platform": "web" if one % 4 else "ios",
            "country": "BE" if one % 5 == 0 else "FR",
            "article": f"Article {one}",
        }
        yield Seen(one, one % 7, LOOK if (one // 4 + week) % 2 else VISIT, who)


def robots(week: int, many: int) -> Iterator[Seen]:
    """They all read the same article: it says what they do, and not who they are."""
    who = {"platform": "web", "country": "SG", "article": "Prices"}
    for one in range(many):
        yield Seen(100 + many * week + one, one % 7, VISIT, who)


def crawled(week: int) -> Iterator[Seen]:
    """Robots come from another country, on the web: these people seem to do less."""
    yield from browsing(week)
    yield from robots(week, 50 if week >= CHANGE else 0)


def chased(week: int) -> Iterator[Seen]:
    """Many robots, that nobody has seen for the last four days."""
    yield from browsing(week)
    for seen in robots(week, 150 if week >= CHANGE else 0):
        if week < WEEKS - 1 or seen.day < 3:
            yield seen


def passing(week: int) -> Iterator[Seen]:
    """New people come each week, then from videos too. Few of these return.

    Only ten of them come in each of the first two weeks. Nothing is written for most of
    the others, who come directly. And twenty people are not new: they came every week.
    """
    videos = 0 if week < CHANGE - 2 else 10 if week < CHANGE else 60
    for one in range(40 + videos):
        source = "Video" if one >= 40 else "Search" if one % 4 == 0 else None
        who = {"source": source} if source else {}
        yield from arrive(one, week, 60 if one < 40 else 5, who)
    for one in range(20):
        yield Seen(9000 + one, one % 7, VISIT, {"source": "Search"})


def locked_out(week: int) -> Iterator[Seen]:
    """Since a version of the application, nobody can open it twice on Android."""
    for one in range(80):
        is_android = one < 40
        in_100 = 5 if is_android and week >= CHANGE else 60
        who = {"platform": "android" if is_android else "ios"}
        yield from arrive(one, week, in_100, who)


def arrive(one: int, week: int, in_100: int, who: dict[str, str]) -> Iterator[Seen]:
    """Somebody new, who comes back three days later so many times out of a hundred."""
    is_back = one * 37 % 100 < in_100
    one += 100 * (week + EARLIER)
    yield Seen(one, one % 4, VISIT, who)
    if is_back:
        # From there, nothing says any more where they came from.
        yield Seen(one, one % 4 + 3, VISIT, {**who, "source": "Direct"})


def forgotten(week: int) -> Iterator[Seen]:
    """Everybody has another name on the first of each month, as with Umami.

    New people come each week. Six in ten come back, on the same day of the next one.
    """
    for one in range(60):
        for later in range(2 if one % 10 < 6 else 1):
            day = one % 7 + later * 7
            month = (STARTS[forgotten] + week * WEEK + timedelta(day)).month
            named = 1000 * month + 100 * (week + EARLIER) + one
            yield Seen(named, day, VISIT, {"platform": "web"})


def unlabelled(week: int) -> Iterator[Seen]:
    """From a Thursday on, the links of the ads no longer say where they come from."""
    for one in range(100):
        is_after = (week, one % 7) >= (CHANGE, 3)
        place = "Newsletter" if one >= 80 else "Direct" if one >= 40 else "Ads"
        is_lost = is_after and place == "Ads" and one >= 2
        yield Seen(one, one % 7, VISIT, {"source": "Direct" if is_lost else place})


def nameless(week: int) -> Iterator[Seen]:
    """The same, where nothing is written for those who come directly.

    The letter has more readers, whom nobody had seen before.
    """
    for seen in unlabelled(week):
        yield seen._replace(who={} if seen.who["source"] == "Direct" else seen.who)
    for one in range(100, 126 if week >= CHANGE else 100):
        yield Seen(one, one % 7, VISIT, {"source": "Newsletter"})


def dried(week: int) -> Iterator[Seen]:
    """The ads are off, and the others come as before. One person had kept the link."""
    for seen in unlabelled(week):
        is_lost = seen.one < 40 and seen.who["source"] == "Direct"
        is_late = seen.one < 2 and week > CHANGE and (seen.one, week) != (0, WEEKS - 2)
        if not is_lost and not is_late:
            yield seen


def renamed(week: int) -> Iterator[Seen]:
    """Two campaigns lose their name on the same day."""
    for one in range(140):
        is_after = (week, one % 7) >= (CHANGE, 3)
        place = "Direct" if one >= 70 else "Ads" if one >= 30 else "Video"
        yield Seen(one, one % 7, VISIT, {"source": "Direct" if is_after else place})


def parted(week: int) -> Iterator[Seen]:
    """The ads lose their name on the day when a letter is sent for the last time."""
    for one in range(100):
        is_after = (week, one % 7) >= (CHANGE, 3)
        place = "Direct" if one >= 70 else "Ads" if one >= 30 else "Letter"
        if not is_after or place != "Letter":
            is_lost = is_after and place == "Ads"
            yield Seen(one, one % 7, VISIT, {"source": "Direct" if is_lost else place})


def unsent(week: int) -> Iterator[Seen]:
    """A letter is sent each Thursday. Then nobody sends it any more.

    Its people ordered more than the others, who are as many as before.
    """
    for one in range(BUYERS):
        yield fill(one, week, 4, {"source": "Direct"})
    for one in range(BUYERS, BUYERS + 40 if week < CHANGE else BUYERS):
        yield fill(one, week, 9, {"source": "Letter"})._replace(day=3)


def praised(week: int) -> Iterator[Seen]:
    """Others come, who order more. Nothing says who they are."""
    for one in range(BUYERS + 120 if week >= CHANGE else BUYERS):
        yield fill(one, week, 4 if one < BUYERS else 9, {"platform": "web"})


def improved(week: int) -> Iterator[Seen]:
    """Three people out of four have the new version, and order more."""
    for one in range(BUYERS):
        is_new = week >= CHANGE and one % 4 < 3
        yield fill(
            one, week, 9 if is_new else 4, {"version": "2.0" if is_new else "1.0"}
        )


def undone(week: int) -> Iterator[Seen]:
    """The same, until only one person in eight can order, for the last three days."""
    for seen in improved(week):
        is_broken = week == WEEKS - 1 and seen.day >= 4 and seen.one % 8
        yield seen._replace(events=CART) if is_broken else seen


def resent(week: int) -> Iterator[Seen]:
    """A cart was sent again when its page was opened again. It is sent once now."""
    for one in range(BUYERS):
        seen = fill(one, week, 8, {"platform": "web"})
        is_twice = week < CHANGE and (one + week) % 2
        yield seen._replace(events=(*CART, *seen.events)) if is_twice else seen


def blocked(week: int) -> Iterator[Seen]:
    """The robots of a country go away: people only seem to look at more products."""
    yield from browsing(week)
    yield from robots(week, 50 if week < CHANGE else 0)


def dearest(week: int) -> Iterator[Seen]:
    """Everybody has to pay the delivery now."""
    for seen in dearer(week):
        is_paid = week >= CHANGE or seen.who["delivery"] == "paid"
        who = {**seen.who, "delivery": "paid" if is_paid else "free"}
        yield fill(seen.one, week, 1 if is_paid else 9, who)


def watched(week: int, testers: int = 5) -> Iterator[Seen]:
    """A few accounts that watch the site fill many carts, and never order."""
    for one in range(BUYERS):
        yield fill(one, week, 9, {"browser": "Chrome"})
    for one in range(testers if week >= CHANGE else 0):
        for day in range(7):
            yield Seen(BUYERS + one, day, CART * 2, {"browser": "Test"})


def measured(week: int) -> Iterator[Seen]:
    """There are twelve of them, and half of the others never order either."""
    for seen in watched(week, testers=12):
        is_buyer = seen.one < BUYERS and seen.one % 2
        yield (
            seen._replace(events=ORDER) if is_buyer else seen._replace(events=CART * 2)
        )


Story = Callable[[int], Iterator[Seen]]
STORIES = (
    dearer,
    crawled,
    chased,
    passing,
    locked_out,
    forgotten,
    unlabelled,
    nameless,
    dried,
    renamed,
    parted,
    unsent,
    praised,
    improved,
    undone,
    resent,
    blocked,
    dearest,
    watched,
    measured,
)
NEWCOMERS = passing, locked_out, forgotten
# Years apart: the end of one says nothing of another. A month begins ten days after the
# change, and the one before ends in its first weeks: ``forgotten`` needs both.
STARTS: dict[Story, date] = {
    story: date(1984 + 2 * at, 2, 1) for at, story in enumerate(STORIES)
}


def events_of(story: Story) -> Iterator[EventRow]:
    for week in range(-EARLIER if story in NEWCOMERS else 0, WEEKS):
        for one, day, events, who in story(week):
            on = STARTS[story] + week * WEEK + timedelta(day)
            for minute, event in enumerate(events):
                yield EventRow(
                    user_id=f"person{STARTS[story].year}{one:04}",
                    timestamp=f"{on} 10:{minute:02}:00",
                    event_name=event,
                    properties=json.dumps(who),
                )


def table_of(stories: Iterable[Story]) -> list[EventRow]:
    events = [event for story in stories for event in events_of(story)]
    # A connection learns the names of the properties from its first events.
    names = (
        *("source", "delivery", "plan", "version"),
        *("platform", "country", "browser", "article"),
    )
    properties = json.dumps(dict.fromkeys(names, "Other"))
    # A wrong date, and the day after the last story, which is not over.
    today = max(STARTS.values()) + WEEKS * WEEK
    assert today < date.today(), "nobody can read the future"
    ends = [
        EventRow(
            user_id=events[0]["user_id"],
            timestamp=f"{at} 09:00:00",
            event_name=events[0]["event_name"],
            properties=properties,
        )
        for at in ("1983-06-01", today)
    ]
    return [*ends, *events]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    table = table_of(story for story in STORIES if story not in NEWCOMERS)
    with connected("test_breaks_publics", table) as connection:
        yield connection


@pytest.fixture(scope="module")
def newcomers(connected) -> Iterator[dict[Story, str]]:
    """A table for each: every event is read to know who is new, which can be slow."""
    with (
        connected("test_breaks_passing", table_of([passing])) as one,
        connected("test_breaks_locked_out", table_of([locked_out])) as two,
        connected("test_breaks_forgotten", table_of([forgotten])) as three,
    ):
        yield {passing: one, locked_out: two, forgotten: three}


@pytest.fixture
def found(ask, newcomers, is_slow):
    def found(story: Story, days: int = 7 * (WEEKS - CHANGE)) -> dict:
        """What the page says so many days after the change."""
        if is_slow and story not in (dearer, passing, unlabelled):
            pytest.skip("the other stories ask the same queries")
        last = STARTS[story] + CHANGE * WEEK + timedelta(days) - DAY
        there = {"connection_id": newcomers[story]} if story in newcomers else {}
        return ask("breaks", end_date=str(last), **there)

    return found


def test_a_step_falls_because_more_people_come_who_seldom_end_it(found):
    answer = found(dearer)
    [step], better = answer["breaks"], answer["better"]
    assert (step["kind"], step["group"], step["elsewhere"]) == ("step", {}, None)
    assert better is None
    assert step["from"] == str(STARTS[dearer] + CHANGE * WEEK)
    assert (step["share"], step["before"]) == (0.5, pytest.approx(0.7))
    assert step["because"] == {
        "group": {"delivery": "paid"},
        "people": BUYERS * 7 // 8,
        "part": 0.5,
        "part_before": 0.25,
        "share": pytest.approx(0.1),
        "share_before": pytest.approx(0.1),
        "elsewhere": pytest.approx(0.9),
    }


def test_nobody_is_accused_of_what_robots_do(found):
    """On the web, people seem to look at fewer products. Those of before still do."""
    [step] = found(crawled)["breaks"]
    assert (step["kind"], step["group"]) == ("step", {})
    assert step["because"] == {
        "group": {"country": "SG"},
        "people": 200,
        "part": pytest.approx(1 / 3),
        "part_before": 0,
        "share": 0,
        "share_before": None,
        "elsewhere": pytest.approx(0.5, abs=0.01),
    }


def test_robots_that_no_longer_come_are_not_told(found):
    assert found(chased) == {"breaks": [], "better": None}


def test_nothing_is_asked_twice(found, newcomers, monkeypatch):
    """A warehouse can be slow, or paid by the query."""
    asked, execute = [], AnalyticsDatabase.execute

    def spied(db: AnalyticsDatabase, query: str, params: list | None = None) -> list:
        asked.append((query, *(params or [])))
        return execute(db, query, params)

    monkeypatch.setattr(AnalyticsDatabase, "execute", spied)
    query_cache.invalidate(newcomers[passing])
    assert found(passing)["breaks"]
    assert len(asked) == len(set(asked))


def test_new_people_come_back_less_because_more_of_them_come_from_videos(found):
    """Since the first of these. The last week is not over: they can still come back."""
    [new] = found(passing)["breaks"]
    assert (new["kind"], new["group"], new["people"]) == ("return", {}, 400)
    assert new["from"] == str(STARTS[passing] + (CHANGE - 2) * WEEK)
    assert new["to"] == str(STARTS[passing] + (WEEKS - 2) * WEEK + 3 * DAY)
    assert (new["share"], new["before"]) == (0.34, 0.625)
    assert new["because"] == {
        "group": {"source": "Video"},
        "people": 200,
        "part": 0.5,
        "part_before": 0,
        "share": pytest.approx(0.05, abs=0.01),
        "share_before": None,
        "elsewhere": 0.625,
    }


def test_what_people_do_more_is_told_apart(found):
    """A new version makes them order more. Nothing goes wrong."""
    answer = found(improved)
    better = answer["better"]
    assert (answer["breaks"], better["kind"], better["end"]) == (
        [],
        "step",
        "order_placed",
    )
    assert better["from"] == str(STARTS[improved] + CHANGE * WEEK)
    assert (better["share"], better["before"]) == (pytest.approx(0.775), 0.4)
    assert better["because"] == {
        "group": {"version": "2.0"},
        "people": BUYERS * 3 // 4,
        "part": 0.75,
        "part_before": 0,
        "share": pytest.approx(0.9),
        "share_before": None,
        "elsewhere": 0.4,
    }


def test_what_goes_better_has_to_last(found):
    assert found(improved, days=27)["better"] is None
    assert found(undone)["better"] is None


@pytest.mark.parametrize("story", [blocked, resent, praised])
def test_nobody_does_it_more(found, story):
    assert found(story) == {"breaks": [], "better": None}


def test_everybody_can_be_like_those_who_seldom_end_it(found):
    """Nobody else fills a cart: they are compared with those of before."""
    [step] = found(dearest)["breaks"]
    assert (step["share"], step["group"]) == (pytest.approx(0.1), {})
    assert step["because"] == {
        "group": {"delivery": "paid"},
        "people": BUYERS,
        "part": 1.0,
        "part_before": 0.25,
        "share": pytest.approx(0.1),
        "share_before": pytest.approx(0.1),
        "elsewhere": pytest.approx(0.9),
    }


def test_a_few_days_do_not_say_who_it_is(found):
    """Others can come for a week-end. It is told of everybody."""
    [step] = found(dearest, days=5)["breaks"]
    assert (step["group"], "because" in step) == ({}, False)
    [step] = found(dearest, days=7)["breaks"]
    assert step["because"]["group"] == {"delivery": "paid"}


@pytest.mark.parametrize("story", [watched, measured])
def test_a_few_people_do_not_explain_it(found, story):
    assert found(story) == {"breaks": [], "better": None}


def source(found: dict) -> dict:
    [one] = found["breaks"]
    return {key: one[key] for key in ("kind", "group", "from", "people", "before")} | {
        "to": one["gained"]
    }


def test_the_ads_lose_their_name(found):
    """As many people come. They seem to come directly."""
    assert source(found(unlabelled)) == {
        "kind": "source",
        "group": {"source": "Ads"},
        "from": str(STARTS[unlabelled] + CHANGE * WEEK + 3 * DAY),
        "people": 2,
        "before": 40,
        "to": {"value": "Direct", "people": 38},
    }


def test_nothing_says_any_more_where_people_come_from(found):
    ads = source(found(nameless))
    assert (ads["group"], ads["to"]) == (
        {"source": "Ads"},
        {"value": None, "people": 38},
    )


def test_what_stops_on_the_same_day_is_told_once(found):
    """Together, they have lost the people that come directly now."""
    [ads] = found(renamed)["breaks"]
    assert (ads["group"], ads["also"]) == ({"source": "Ads"}, ["Video"])
    assert (ads["before"], ads["gained"]) == (40, {"value": "Direct", "people": 70})


def test_what_stops_on_the_same_day_can_have_another_reason(found):
    """The people of the letter do not come any more, and those of the ads still do."""
    [ads] = found(parted)["breaks"]
    assert (ads["group"], ads["also"]) == ({"source": "Ads"}, ["Letter"])
    assert ads["gained"] == {"value": "Direct", "people": 40}


def test_a_source_has_to_be_missing_for_three_whole_weeks(found):
    """Its day is a Thursday, the only one when people came from there."""
    [gone] = found(unsent, days=21)["breaks"]
    assert (gone["kind"], gone["group"]) == ("people", {"source": "Letter"})
    letter = source(found(unsent))
    assert (letter["group"], letter["to"]) == ({"source": "Letter"}, None)
    assert letter["from"] == str(STARTS[unsent] + CHANGE * WEEK + 3 * DAY)


def test_nobody_clicks_on_the_ads_any_more(found):
    """But one person, in the three whole weeks that follow."""
    ads = source(found(dried))
    assert (ads["group"], ads["to"]) == ({"source": "Ads"}, None)
    assert ads["people"] == 0.3


def test_new_people_no_longer_come_back_on_android(found):
    [new] = found(locked_out)["breaks"]
    assert (new["kind"], new["group"]) == ("return", {"platform": "android"})
    assert new["from"] == str(STARTS[locked_out] + CHANGE * WEEK)
    shares = new["share"], new["before"], new["elsewhere"]
    assert shares == pytest.approx((0.05, 0.6, 0.6), abs=0.03)


def test_nobody_is_new_when_everybody_has_another_name_each_month(found):
    """Of those who came in the last week of March, nobody seems to come back."""
    start = STARTS[forgotten]
    days = start.replace(month=4, day=7) - (start + CHANGE * WEEK) + DAY
    assert found(forgotten, days=days.days) == {"breaks": [], "better": None}


def test_the_thread_of_new_people_starts_with_the_same_number(found, ask, newcomers):
    """The interface goes there: they came from this place the first time."""
    for story, name in ((passing, "source"), (locked_out, "platform")):
        [new] = found(story)["breaks"]
        those = new.get("because", new)
        came = {"analysis": "sources", "count": "New people", "words": {"by": name}}
        thread = json.dumps([{**came, "row": those["group"][name]}])
        days = {"start_date": new["from"], "end_date": new["to"]}
        line = ask("thread", connection_id=newcomers[story], thread=thread, **days)
        assert line["people"] == those["people"]

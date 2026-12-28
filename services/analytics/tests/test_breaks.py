"""What the search looks at, and when a number that falls is a break."""

from datetime import date, timedelta

import pytest
from fastapi import HTTPException

from services.analytics.breaks.broken import (
    each_week,
    has_same_cause,
    is_another_public,
    is_ended_less,
    is_everywhere,
    since_when,
    usual_share,
    who_falls,
)
from services.analytics.breaks.checks import (
    Held,
    Regulars,
    Side,
    last_loaded,
    that_holds,
)
from services.analytics.breaks.counts import Counts
from services.analytics.breaks.falls import day_of_fall, fall_of, is_over
from services.analytics.breaks.groups import that_say_who
from services.analytics.breaks.leaving import Loss, Seen, by_name, have_left, left_since
from services.analytics.breaks.search import first_ones
from services.analytics.breaks.steps import Step, that_are_read, that_lead
from services.analytics.breaks.weeks import DAY, WEEK, Weeks

MONDAY = date(2025, 3, 3)
NOBODY = Regulars()


@pytest.mark.parametrize(
    ("people", "weeks"),
    [
        pytest.param([90_000] * 12, [0, 3, 6, 9], id="far from each other"),
        pytest.param([2_000] * 10, [0, 2, 4, 6, 8], id="with fewer people, more weeks"),
        pytest.param([30] * 8, [0, 1, 2, 3, 4, 5, 6, 7], id="all of them"),
        # Somebody tried it once, months before.
        pytest.param([1, 0, 0, 0, 0, 0, 9, 9, 9], [0, 6, 7, 8], id="when people came"),
    ],
)
def test_the_weeks_that_say_what_people_do_next(people, weeks):
    assert that_are_read(people) == weeks


# On how many days somebody did each thing, and how many times it was their first day.
SHOP = {
    ("home", "home"): (400, 100),
    ("cart", "cart"): (120, 60),
    ("order", "order"): (100, 55),
}


def test_a_step_starts_with_what_leads_to_it_the_most_surely():
    both = {("home", "cart"): (120, 30), ("home", "order"): (100, 25)}
    ways = {**SHOP, **both, ("cart", "order"): (90, 45), ("order", "cart"): (10, 5)}
    assert that_lead(ways) == [Step("home", "cart"), Step("cart", "order")]


@pytest.mark.parametrize(
    ("start", "end", "starts", "both"),
    [
        pytest.param("cart", "quote", (120, 40), (24, 8), id="one time in five"),
        pytest.param(
            "trial", "plan", (40, 35), (20, 20), id="almost nobody starts again"
        ),
    ],
)
def test_it_is_a_step(start, end, starts, both):
    ways = {(start, start): starts, (end, end): both, (start, end): both}
    assert that_lead(ways) == [Step(start, end)]


@pytest.mark.parametrize(
    ("end", "ways"),
    [
        pytest.param("refused", {("cart", "refused"): (30, 20)}, id="a failure"),
        pytest.param("rare", {("cart", "rare"): (5, 5)}, id="almost nobody does it"),
        pytest.param("late", {("new", "late"): (20, 15)}, id="almost nobody starts"),
        pytest.param("help", {("cart", "help"): (14, 9)}, id="done without it"),
        pytest.param(
            "tip",
            {("cart", "tip"): (20, 9), ("tip", "cart"): (25, 9)},
            id="done before",
        ),
        pytest.param("gift", {("home", "gift"): (30, 10)}, id="it seldom follows"),
        # Fewer and fewer of their days have it, and nothing is wrong.
        pytest.param("joined", {("home", "joined"): (90, 80)}, id="done once"),
    ],
)
def test_it_is_no_step(end, ways):
    each = {"rare": (5, 4), "joined": (90, 90)}.get(end, (30, 20))
    ways = {**SHOP, ("new", "new"): (25, 20), (end, end): each, **ways}
    assert end not in {step.end for step in that_lead(ways)}


def test_a_property_makes_groups_when_it_says_who_people_are():
    """On 1,000 days of 200 people: the days it is known, it is single, and its values."""
    counted = {
        "country": (1000, 990, 12),
        "plan": (400, 400, 3),
        "page": (1000, 300, 40),  # it changes all the time
        "session": (1000, 990, 900),  # nobody shares it
        "coupon": (100, 100, 5),  # almost nobody has it
        "application": (1000, 1000, 1),
    }
    assert that_say_who(counted, days=1000, people=200) == ["plan", "country"]


def test_many_small_properties_leave_a_place_to_the_clients():
    counted = {f"has_{at:02}": (90, 90, 2) for at in range(12)}
    counted |= {"client": (90, 90, 40), "country": (90, 90, 12)}
    names = that_say_who(counted, days=90, people=90)
    assert names == [
        *(f"has_{at:02}" for at in (0, 1, 2, 3, 4, 9, 10, 11)),
        "country",
        "client",
    ]


@pytest.mark.parametrize(
    ("started", "ended", "usual", "week"),
    [
        pytest.param([20] * 10, [16] * 6 + [6] * 4, [0.8] * 10, 6, id="it breaks"),
        pytest.param(
            [20] * 14, [16] * 4 + [2] + [16] * 5 + [6] * 4, [0.8] * 14, 10, id="again"
        ),
        pytest.param(
            [2] * 27,
            [2, 1, 2] * 5 + [0, 1, 0] * 4,
            [0.9] * 27,
            15,
            id="a few each week",
        ),
        pytest.param(
            [20] * 10,
            [16] * 6 + [8] * 4,
            [0.8] * 6 + [0.4] * 4,
            None,
            id="so do others",
        ),
        pytest.param(
            [20] * 10, [16] * 6 + [4] + [16] * 3, [0.8] * 10, None, id="it is over"
        ),
        pytest.param([2] * 10, [2] * 6 + [1] * 4, [0.8] * 10, None, id="a few tries"),
        pytest.param([0] * 7 + [20] * 3, [0] * 7 + [4] * 3, [0.8] * 10, None, id="new"),
        pytest.param([20] * 10, [4] * 10, [0.8] * 10, None, id="it was always so"),
        pytest.param(
            [900] * 9, [800] * 5 + [700] * 4, [0.9] * 9, None, id="a bit less"
        ),
    ],
)
def test_a_break_lasts_until_now_and_is_not_what_everybody_does(
    started, ended, usual, week
):
    fall = fall_of(started, ended, usual, less=0.75)
    assert (fall and fall.week) == week


def each_day(*ended: int) -> dict[date, tuple[int, int]]:
    """Ten tries a day."""
    return {MONDAY + timedelta(at): (10, done) for at, done in enumerate(ended)}


@pytest.mark.parametrize(
    ("ended", "day"),
    [
        pytest.param([9] * 40 + [3] * 5, 40, id="the day it breaks"),
        pytest.param([9] * 40 + [8] * 5, None, id="nearly as many"),
        pytest.param([6, 7] * 20 + [4], None, id="a bad day"),
        pytest.param([9] * 10 + [3] * 5, None, id="nobody knows yet what is usual"),
        pytest.param([9] * 40 + [6] * 4 + [1] * 30, 40, id="it comes little by little"),
        pytest.param([9] * 43 + [6, 7] + [1] * 20, 45, id="two bad days before"),
        pytest.param([9] * 30 + [6] * 20 + [1] * 20, 50, id="worse for weeks before"),
        pytest.param(
            [9] * 40 + [0] * 3 + [9] * 5 + [1] * 20, 48, id="solved, then again"
        ),
        pytest.param([*[9] * 5, 3, 3] * 6 + [0] * 20, 42, id="after a weekend, as low"),
        pytest.param([*[9] * 5, 3, 3] * 5 + [9] * 5 + [0] * 20, 40, id="on a weekend"),
    ],
)
def test_the_day_of_a_break_is_the_one_that_separates_best(ended, day):
    found = day_of_fall(each_day(*ended), less=0.75)
    assert found == (None if day is None else MONDAY + timedelta(day))


@pytest.mark.parametrize(
    ("since", "over"),
    [
        pytest.param([0] * 2 + [9] * 5, True, id="it works again"),
        pytest.param([0] * 2 + [7, 8] * 5, True, id="almost as well as before"),
        pytest.param([0] * 7, False, id="nobody can"),
        pytest.param([6] * 5 + [0] * 5, False, id="it gets worse"),
        pytest.param([4, 5, 6] * 4 + [9], False, id="a good day"),
    ],
)
def test_a_break_is_over_when_people_end_it_again(since, over):
    days = each_day(*[9] * 30, *since)
    assert is_over(days, MONDAY + timedelta(30), less=0.75) == over


@pytest.mark.parametrize(
    ("ended", "last"),
    [
        pytest.param([0, 1, 2, 5, 6], 6, id="yesterday"),
        pytest.param([0, 1, 2], 2, id="its table is loaded every four days"),
        pytest.param([], 6, id="never"),
    ],
)
def test_what_is_not_loaded_yet_is_not_known(ended, last):
    done = [MONDAY + timedelta(day) for day in ended]
    assert last_loaded(done, MONDAY + timedelta(6)) == MONDAY + timedelta(last)


def test_after_a_week_it_is_no_longer_late():
    assert last_loaded([MONDAY], MONDAY + WEEK) == MONDAY + WEEK


def some(
    people: int,
    share: float,
    *,
    tries: int = 4,
    mean: float | None = None,
    regulars: Regulars = NOBODY,
):
    """People who try four times each, and end this share of it."""
    started = tries * people
    return Side(people, started, round(share * started), mean or share, 0.05, regulars)


@pytest.mark.parametrize(
    ("now", "before", "others", "usual"),
    [
        pytest.param(some(40, 0.4), some(40, 0.8), some(90, 0.9), 0.8, id="it breaks"),
        pytest.param(some(40, 0.4), None, some(90, 0.9), 0.9, id="a new version"),
        pytest.param(some(40, 0.4), some(40, 0.8), None, 0.8, id="for everybody"),
        pytest.param(some(40, 0.4), None, None, None, id="nothing to compare with"),
        pytest.param(some(40, 0.4), some(40, 0.4), some(90, 0.9), None, id="as always"),
        pytest.param(some(40, 0.4), some(40, 0.8), some(90, 0.4), None, id="as others"),
        pytest.param(
            some(9, 0.1), some(9, 0.8), some(90, 0.9), None, id="a few people"
        ),
        pytest.param(some(9000, 0.7), some(9000, 0.8), None, None, id="a bit less"),
        # Somebody tries hundreds of times. The others end it as they did.
        pytest.param(
            some(40, 0.4, mean=0.8), some(40, 0.8), some(90, 0.9), None, id="one person"
        ),
    ],
)
def test_these_people_end_less_than_they_did_and_than_others_do(
    now, before, others, usual
):
    sides = {(True, True): now, (True, False): before, (False, True): others}
    assert usual_share({at: side for at, side in sides.items() if side}) == usual


@pytest.mark.parametrize(
    ("regulars", "is_rarer", "is_another"),
    [
        pytest.param(Regulars(30, 0.4, 0.8), False, False, id="they end it less"),
        pytest.param(Regulars(30, 0.8, 0.8), True, True, id="they do not"),
        # Those who come back are the ones who had failed.
        pytest.param(Regulars(20, 0.4, 0.1), True, False, id="few of them"),
        pytest.param(Regulars(20, 0.4, 0.1), False, True, id="few, and as many ends"),
        pytest.param(NOBODY, True, False, id="nobody is known twice"),
    ],
)
def test_new_people_who_end_it_less_break_nothing(regulars, is_rarer, is_another):
    """A hundred people try since then. Some of them had tried before."""
    now = some(100, 0.4, regulars=regulars)
    assert is_another_public(now, is_rarer=is_rarer) == is_another


def test_a_few_regulars_do_not_speak_for_everybody():
    """Nine people out of ten: as many as the group, and nothing to rely on."""
    now = some(10, 0.4, regulars=Regulars(9, 0.8, 0.8))
    assert not is_another_public(now, is_rarer=True)


@pytest.mark.parametrize(
    ("here", "others", "is_rarer"),
    [
        pytest.param([9] * 28 + [3] * 5, [], True, id="it breaks"),
        pytest.param([9] * 28 + [9] * 5, [], False, id="a campaign takes none away"),
        # Three times more people come, and as many orders are placed.
        pytest.param([9] * 28 + [9] * 5, [9] * 28 + [27] * 5, True, id="a sale"),
        pytest.param([9] * 28 + [3] * 5, [9] * 28 + [3] * 5, False, id="a holiday"),
        pytest.param([9] * 28 + [3] * 5, [1] + [0] * 32, True, id="almost no others"),
        # What is older than four weeks says nothing of today.
        pytest.param([1] * 60 + [9] * 28 + [3] * 5, [], True, id="it grew"),
    ],
)
def test_a_break_takes_ends_away(here, others, is_rarer):
    since = MONDAY + timedelta(len(here) - 5)
    last = MONDAY + timedelta(len(here) - 1)
    found = is_ended_less(each_day(*here), each_day(*others), since, last)
    assert found == is_rarer


@pytest.mark.parametrize(
    ("versions", "found"),
    [
        pytest.param([(100, 20), (100, 80)], ("version", "0"), id="it has all of it"),
        pytest.param([(180, 36), (30, 6)], None, id="the others are not back"),
        pytest.param([(180, 0), (60, 40)], None, id="the others are almost back"),
        pytest.param([(190, 40), (10, 8)], None, id="almost no others"),
        pytest.param([(180, 120), (20, 15)], None, id="the others, by chance"),
        pytest.param([(90, 40), (90, 66), (90, 66)], None, id="a part of it"),
    ],
)
def test_a_value_has_the_whole_break_when_the_others_have_nothing(versions, found):
    """Eight in ten are usual. Two countries break alike."""
    tries, done = (sum(one) for one in zip(*versions, strict=True))
    held: Held = {("version", str(at)): one for at, one in enumerate(versions)}
    held |= {("country", at): (tries // 2, done // 2) for at in ("FR", "DE")}
    assert that_holds(held, 0.8) == found


@pytest.mark.parametrize(
    ("ended", "day"),
    [
        pytest.param([3] * 30, 0, id="a new version was never better"),
        pytest.param([9] * 40 + [3] * 9, 40, id="its own day"),
        pytest.param([6] * 60, 45, id="the one of the larger group"),
    ],
)
def test_a_smaller_group_has_its_own_day(ended, day):
    until = MONDAY + timedelta(5 if len(ended) == 30 else 45)
    assert since_when(each_day(*ended), until) == MONDAY + timedelta(day)


@pytest.mark.parametrize(
    ("belgium", "everywhere"),
    [
        pytest.param([8] * 4 + [4] * 4, True, id="as much as the others"),
        pytest.param([8] * 4 + [0] * 4, False, id="most of it"),
    ],
)
def test_everybody_ends_it_less_when_no_group_makes_most_of_it(belgium, everywhere):
    others = [32] * 4 + ([16] * 4 if everywhere else [30] * 4)
    whole = [sum(week) for week in zip(belgium, others, strict=True)]
    counts = Counts(
        8,
        {
            None: {"cart": [50] * 8, "order": whole},
            ("country", "BE"): {"cart": [10] * 8, "order": belgium},
        },
    )
    assert is_everywhere(counts, Step("cart", "order"), 4) == everywhere


def orders_of(**platforms: tuple[int, list[int]]) -> Counts:
    """How many carts are filled on each platform every week, and the orders."""
    times = {
        ("platform", name): {"cart": [carts] * len(orders), "order": orders}
        for name, (carts, orders) in platforms.items()
    }
    everybody = {
        event: [
            sum(week)
            for week in zip(*(one[event] for one in times.values()), strict=True)
        ]
        for event in ("cart", "order")
    }
    return Counts(len(everybody["cart"]), {None: everybody, **times})


FINE, BROKEN = [80] * 10, [80] * 7 + [20] * 3


@pytest.mark.parametrize(
    ("counts", "groups"),
    [
        pytest.param(
            orders_of(android=(100, BROKEN), ios=(100, BROKEN), web=(20, [16] * 10)),
            [None],
            id="nearly everybody",
        ),
        pytest.param(
            orders_of(
                android=(1000, [800] * 7 + [100] * 3),
                ios=(1000, [800] * 7 + [300] * 3),
            ),
            [None, ("platform", "android")],
            id="everybody, and one of them more",
        ),
        pytest.param(
            orders_of(android=(100, BROKEN), ios=(100, FINE)),
            [("platform", "android"), None],
            id="half of them",
        ),
        pytest.param(
            orders_of(android=(100, BROKEN), ios=(900, [720] * 10)),
            [("platform", "android")],
            id="a few of them",
        ),
        pytest.param(orders_of(web=(100, BROKEN)), [None], id="there is only one"),
    ],
)
def test_a_group_is_looked_at_first_when_it_explains_the_fall(counts, groups):
    fallen = who_falls(counts, Step("cart", "order"))
    assert fallen and fallen.groups == groups


def test_nobody_is_looked_at_when_nothing_falls():
    counts = orders_of(android=(100, FINE), ios=(100, FINE))
    assert who_falls(counts, Step("cart", "order")) is None


@pytest.mark.parametrize(
    ("other", "is_same"),
    [
        pytest.param({"from": "2025-04-03", "group": {"os": "iOS"}}, True, id="same"),
        pytest.param({"from": "2025-04-01", "group": {}}, True, id="more people"),
        pytest.param({"from": "2025-04-20", "group": {"os": "iOS"}}, False, id="later"),
        pytest.param(
            {"from": "2025-04-03", "group": {"os": "Web"}}, False, id="others"
        ),
    ],
)
def test_the_steps_that_break_together_are_told_once(other, is_same):
    one = {"from": "2025-04-03", "group": {"os": "iOS", "version": "5.2"}}
    assert has_same_cause(one, other) == is_same


@pytest.mark.parametrize(
    ("people", "others", "week"),
    [
        pytest.param([30] * 12 + [16, 8, 5, 4], [300] * 16, 12, id="they leave"),
        pytest.param(
            [30] * 12 + [15] * 4, [300] * 12 + [150] * 4, None, id="so do others"
        ),
        pytest.param([30, 8] * 6 + [8] * 4, [300] * 16, None, id="they come and go"),
        pytest.param([4] * 12 + [0] * 4, [300] * 16, None, id="a few people"),
        pytest.param([30] * 14 + [4] * 2, [300] * 16, None, id="two weeks off"),
        pytest.param(
            [30] * 8 + [4] + [30] * 3 + [4] * 4, [300] * 16, 12, id="off before too"
        ),
        pytest.param([30] * 12 + [22] * 4, [300] * 16, None, id="most of them stay"),
        pytest.param([30] * 4 + [4] * 4, [300] * 8, None, id="nobody knows them yet"),
    ],
)
def test_a_group_leaves_when_it_came_every_week_and_the_others_still_do(
    people, others, week
):
    assert left_since(people, others) == week


@pytest.mark.parametrize(
    ("losses", "first"),
    [
        # Five other people of this country come, and one of them was away last week.
        pytest.param(
            [("country", 35, 4), ("client", 30, 0)], "client", id="its country"
        ),
        pytest.param(
            [("country", 90, 0), ("client", 30, 0)], "country", id="a country"
        ),
        pytest.param([("trade", 30, 0), ("client", 30, 0)], "client", id="its trade"),
        pytest.param([("trade", 30, 0), ("client", 31, 0)], "client", id="or almost"),
    ],
)
def test_people_who_leave_are_told_under_their_best_name(losses, first):
    """How many came each week, and how many still do."""
    names = {"client": 40, "country": 12, "trade": 6}
    found = [Loss((name, "x"), 8, usual, still) for name, usual, still in losses]
    assert by_name(found, names)[0].group[0] == first


@pytest.mark.parametrize(
    ("now", "before", "others", "left"),
    [
        pytest.param(Seen(30, 26), Seen(30, 2), Seen(300, 30), True, id="they left"),
        pytest.param(Seen(30, 26), Seen(30, 24), Seen(300, 30), False, id="as always"),
        pytest.param(Seen(30, 26), Seen(30, 2), Seen(300, 250), False, id="as others"),
        pytest.param(Seen(4, 4), Seen(30, 2), Seen(300, 30), False, id="a few people"),
        pytest.param(Seen(20, 14), Seen(20, 0), Seen(8, 3), False, id="a few others"),
        pytest.param(Seen(10, 8), Seen(10, 1), Seen(900, 200), False, id="by chance"),
        pytest.param(Seen(10, 9), Seen(10, 1), Seen(900, 200), True, id="or hardly"),
        pytest.param(
            Seen(900, 300), Seen(900, 180), Seen(9000, 1800), False, id="most stay"
        ),
    ],
)
def test_people_left_when_they_are_gone_more_than_before_and_than_others(
    now, before, others, left
):
    assert have_left(now, before, others) == left


def test_a_day_that_no_week_has_is_left_out():
    """An engine can read a moment in another time zone, and put it a day away."""
    weeks = Weeks(MONDAY - DAY, 4)
    mondays = [MONDAY + number * WEEK for number in (-5, -4, -1, 0)]
    assert [weeks.at(monday) for monday in mondays] == [None, 0, 3, None]


def test_a_week_with_few_tries_is_read_with_the_ones_next_to_it():
    """Five carts a week, then a break in the middle of the fourth week."""
    weeks = Weeks(MONDAY + timedelta(days=41), 6)
    paid = {0: 5, 1: 2, 2: 5, 3: 3, 4: 0, 5: 1}
    days = {weeks.start(week): (5, done) for week, done in paid.items()}
    days[weeks.start(3) + timedelta(days=3)] = (15, 0)
    since = weeks.start(3) + timedelta(days=3)
    assert each_week(days, weeks, since) == pytest.approx([0.8, 0.8, 0.8, 0, 0, 0.04])


def test_a_week_with_enough_tries_is_read_alone():
    weeks = Weeks(MONDAY + timedelta(days=27), 4)
    done = {1: 15, 2: 10, 3: 5}
    days = {weeks.start(week): (20, many) for week, many in done.items()}
    # Nobody tried in the first week: it says nothing.
    assert each_week(days, weeks, weeks.start(3)) == [None, 0.75, 0.5, 0.25]


def test_it_tells_three_things_and_looks_no_further():
    candidates = iter([{"at": 0}, None, {"at": 1}, {"at": 2}, {"at": 3}])
    first = [{"at": 0}, {"at": 1}, {"at": 2}]
    assert first_ones(candidates, goes_on=lambda: True) == (first, True)
    assert list(candidates) == [{"at": 3}]


def test_it_stops_when_it_took_too_long():
    candidates = iter([None, {"at": 0}])
    assert first_ones(candidates, goes_on=lambda: False) == ([], False)
    assert list(candidates) == [{"at": 0}]


def test_it_tells_what_it_knows_when_a_question_has_no_answer():
    def ask_too_much(*known: dict):
        yield from known
        raise HTTPException(504, "Too long a question")

    one = {"at": 0}
    assert first_ones(ask_too_much(one), goes_on=lambda: True) == ([one], False)
    with pytest.raises(HTTPException):
        first_ones(ask_too_much(), goes_on=lambda: True)

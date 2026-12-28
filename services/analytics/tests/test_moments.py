"""What is worth telling in a history: invented series, and what people would say."""

import pytest

from services.analytics.threads.moments import (
    Moment,
    Part,
    changes,
    levels,
    moments,
)

# An application that starts, waits, takes off, and is still going.
STORY = [30, 200, 210, 195, 460, 440, 470, 900, 310]


def parts(*people, cut=()):
    return [
        Part(count, whole=at not in {one % len(people) for one in cut})
        for at, count in enumerate(people)
    ]


def told(people, *, cut=(), **more):
    asked = {"unit": "month", "starts": False, "runs": False, **more}
    return [
        (one.kind, one.first, one.last)
        for one in moments(parts(*people, cut=cut), **asked)
    ]


@pytest.mark.parametrize(
    ("people", "expected"),
    [
        ([], []),
        ([50], [1]),
        ([50, 52, 49, 51], [4]),
        ([200, 210, 195, 460, 440, 470, 900], [3, 3, 1]),
        # It has to last, or to be large.
        ([1000, 1000, 1300, 1000, 1000], [5]),
        ([1000, 1000, 1300, 1300, 1300], [2, 3]),
        ([1000, 1000, 2000, 1000, 1000], [2, 1, 2]),
        # A few people more or less are chance.
        ([3, 5, 2, 6, 4], [5]),
        ([0, 0, 0, 40, 42], [3, 2]),
    ],
)
def test_a_level_is_where_as_many_people_come_each_time(people, expected):
    assert [len(level) for level in levels(people)] == expected


def test_it_tells_a_history_in_its_order():
    assert told(STORY, cut=(0, -1), starts=True, runs=True) == [
        ("start", 0, 0),
        ("quiet", 1, 3),
        ("rise", 4, 4),
        ("record", 7, 7),
        ("now", 8, 8),
    ]


def test_a_rise_says_from_what_and_until_when():
    """The record that comes later is not a way back."""
    still = moments(parts(200, 210, 460, 440, 470, 900), unit="month")
    assert Moment("rise", 2, 2, before=1, until=5) in still
    over = moments(parts(200, 210, 460, 440, 205, 198), unit="month")
    assert Moment("rise", 2, 2, before=1, until=3) in over


def test_what_is_between_two_levels_is_neither():
    (quiet, rise) = moments(parts(100, 104, 180, 400, 390, 410), unit="month")
    assert (quiet.kind, quiet.last) == ("quiet", 1)
    assert rise == Moment("rise", 3, 3, before=1, until=5)


def test_a_rise_starts_where_it_is_already_nearer_to_the_top():
    """A website opens in the fifth month: this is when it takes off."""
    people = [58, 55, 61, 67, 383, 508, 610, 640]
    rise = next(one for one in moments(parts(*people), unit="month") if one.first == 4)
    assert rise == Moment("rise", 4, 4, before=3, until=7)


def test_the_first_part_can_be_a_level():
    (rise,) = moments(parts(300, 900, 910, 905), unit="month")
    assert rise == Moment("rise", 1, 1, before=0, until=3)


def test_a_climb_is_told_once():
    people = [30, 300, 620, 1000, 1450, 1900, 2500, 3100, 900]
    assert told(people, cut=(0, -1), starts=True, runs=True) == [
        ("start", 0, 0),
        ("climb", 1, 7),
        ("now", 8, 8),
    ]


def test_a_climb_can_be_slow():
    people = [1009, 1031, 1043, 1094, 1148, 1216, 1249, 1319, 1444, 1389, 1528, 1654]
    assert told(people) == [("climb", 0, 11)]


def test_a_climb_is_not_a_single_step():
    assert [kind for kind, *_ in told([200, 210, 440, 460, 470, 480, 900])] == [
        *("quiet", "rise", "record")
    ]


def test_after_a_peak_it_tells_what_stays():
    people = [45, 38, 52, 41, 2300, 120, 90, 80, 85, 82]
    assert moments(parts(*people), unit="month")[1:] == [
        Moment("record", 4, 4, before=3),
        Moment("rise", 5, 5, before=3, until=9),
    ]


@pytest.mark.parametrize(
    "people", [[900, 700, 500, 350, 250], [2400, 1500, 1100, 900, 780, 700, 690, 650]]
)
def test_a_slide_too(people):
    assert told(people) == [("slide", 0, len(people) - 1)]


@pytest.mark.parametrize(
    ("people", "expected"),
    [
        # A client that leaves: all its people come, then fewer each week.
        ([30, 30, 30, 30, 30, 30, 27, 16, 10, 5, 5, 4], ("slide", 5, 11)),
        ([61, 63, 58, 62, 60, 61, 47, 33, 22, 14, 9], ("slide", 5, 10)),
        ([20, 21, 19, 20, 20, 28, 37, 49, 66, 84], ("climb", 4, 9)),
    ],
)
def test_a_slope_starts_when_the_calm_ends(people, expected):
    """Since when? This is what somebody asks first."""
    assert told(people) == [expected]


def test_a_fall_lasts_or_is_the_last_news():
    assert told([500, 510, 495, 300, 310, 290]) == [("fall", 3, 3)]
    assert told([500, 510, 495, 505, 500, 300]) == [("fall", 5, 5)]
    assert told([500, 510, 495, 300, 505, 500]) == []


def test_a_fall_in_the_middle_of_a_climb_is_told():
    """People leave for a whole summer, and it takes a year to repair it."""
    people = [80, 120, 165, 205, 255, 290, 310, 260, 220, 222, 265, 310, 350, 430, 520]
    assert told(people) == [("climb", 0, 6), ("slide", 6, 8), ("climb", 8, 14)]


def test_a_climb_stops_at_its_top():
    """A game that everybody plays, and that its author removes."""
    people = [15, 30, 60, 125, 260, 480, 890, 1660, 860, 25]
    climb, fall = moments(parts(*people), unit="month")
    assert (climb.kind, climb.first, climb.last) == ("climb", 0, 7)
    assert fall == Moment("fall", 9, 9, before=7)


def test_what_comes_after_the_record_is_told_from_it():
    """The wave stops, and most of the people of the wave leave."""
    people = [290, 2430, 1850, 1350, 1260, 1190, 1155, 1130, 1100, 1080]
    assert moments(parts(*people), unit="month") == [
        Moment("record", 1, 1, before=0),
        Moment("slide", 1, 9),
    ]


def test_after_a_slope_it_says_what_is_steady():
    people = [1140, 2220, 1660, 1360, 1150, 1000, 930, 900, 860, 825, 830, 835, 828]
    assert told(people) == [("record", 1, 1), ("slide", 1, 9), ("steady", 10, 12)]
    assert told([145, 190, 240, 260, 265, 300, 330, 312, 315, 300]) == [
        ("climb", 0, 6),
        ("steady", 7, 9),
    ]


def test_a_climb_can_be_small():
    people = [745, 785, 910, 930, 918, 935, 957, 983, 978, 1008, 1012]
    assert told(people) == [("climb", 0, 10)]


def test_a_month_that_is_an_exception_does_not_stop_a_climb():
    """A campaign brings twice more people, and the application grows as before."""
    people = [680, 1040, 1090, 1270, 1420, 1600, 1780, 1980, 2120, 4430, 2620, 2760]
    assert told(people) == [("climb", 0, 11), ("record", 9, 9)]


def test_one_month_that_goes_back_is_not_a_move():
    """Sales in January, holidays in August, and the best month at the end."""
    people = [5500, 7200, 5580, 6390, 6450, 6820, 6720, 7090, 5520, 7270, 7640, 9810]
    assert told(people) == [("climb", 0, 10), ("record", 11, 11)]


def test_a_climb_starts_where_the_rise_ends():
    """An opening in a country, and then it grows by itself."""
    people = [44, 50, 52, 56, 360, 540, 640, 810, 950, 1210, 1300, 1550]
    calm, rise, climb = moments(parts(*people), unit="month")
    assert (calm.kind, calm.last) == ("quiet", 3)
    assert rise == Moment("rise", 4, 4, before=3, until=11)
    assert (climb.kind, climb.first, climb.last) == ("climb", 4, 11)


def test_a_small_step_is_not_a_fall_by_itself():
    """Few people: from one week to the next, a third of them can be missing by chance."""
    people = [24, 26, 35, 46, 35, 41, 38, 60, 42, 37, 26]
    assert told(people) == [("climb", 0, 7)]


def test_it_keeps_the_last_move_and_the_largest_ones():
    moves = [100, 150, 220, 330, 480, 240, 230, 235, 700, 690, 705, 480, 490]
    found = told([50, *moves, 40], cut=(0, -1), starts=True, runs=True)
    assert found == [
        ("start", 0, 0),
        ("climb", 1, 5),
        ("rise", 9, 9),
        ("fall", 12, 12),
        ("now", 14, 14),
    ]


def test_nothing_happens_when_it_is_steady():
    assert told([500, 510, 495, 505, 490]) == [("steady", 0, 4)]


def test_a_record_stands_out():
    assert told([500, 510, 900, 505, 490]) == [("record", 2, 2)]
    assert ("record", 3, 3) not in told([500, 510, 495, 520, 490])


@pytest.mark.parametrize("cut", [(0,), (-1,)])
def test_a_part_that_is_cut_is_not_compared(cut):
    people = [500, 505, 490, 510, 500]
    people[cut[0]] = 40
    (steady,) = told(people, cut=cut)
    assert steady[0] == "steady"
    assert steady[2] - steady[1] == 3


def test_the_record_can_be_the_start_or_now():
    first, *_ = moments(
        parts(900, 200, 210, 190, cut=(0,)), unit="month", starts=True, runs=False
    )
    assert (first.kind, first.is_record) == ("start", True)
    *_, last = moments(
        parts(200, 210, 190, 900, cut=(-1,)), unit="month", starts=False, runs=True
    )
    assert (last.kind, last.is_record) == ("now", True)


def test_days_have_their_weekends():
    week = [100, 102, 98, 101, 99, 30, 25]
    assert told(week * 3, unit="day") == []
    assert told([*week, 12], cut=(-1,), unit="day", runs=True) == []
    days = parts(*week, *week[:3], 260)
    assert moments(days, unit="day") == [Moment("record", 10, 10)]


def test_it_never_tells_more_than_five():
    people = [500, 300, 310, 900, 910, 2000, 400, 410, 390]
    found = told(people, cut=(0, -1), starts=True, runs=True)
    assert [kind for kind, *_ in found] == ["start", "rise", "record", "fall", "now"]


# How many people came in each part, then how many of them did each thing.
CAME = [200, 150, 160, 240, 250, 260]


def test_a_habit_can_change():
    done = {
        "home": [160, 121, 126, 193, 201, 207],
        "search": [24, 17, 90, 131, 148, 150],
    }
    [change, *_] = changes(CAME, done)
    assert (change.event, change.since) == ("search", 2)


def test_what_is_new_needs_less():
    done = {"home": [160, 121, 126, 193, 201, 207], "export": [0, 0, 0, 24, 27, 25]}
    [change, *_] = changes(CAME, done)
    assert (change.event, change.since, change.is_new) == ("export", 3, True)


# A website opens, and brings many people who do not ask for a quotation.
OPENS = [55, 57, 62, 66, 380, 500, 620, 800]
QUOTES = [52, 55, 58, 60, 56, 55, 60, 58]


@pytest.mark.parametrize(
    ("came", "did", "by_others"),
    [
        (OPENS, QUOTES, True),
        # The website closes: those who stay are the ones who always did it.
        (OPENS[::-1], QUOTES[::-1], True),
        # More people come, and still most of those who did it stop.
        ([50, 55, 60, 90, 100, 110], [40, 44, 47, 12, 14, 13], False),
        ([50, 55, 60, 300, 310, 320], [40, 44, 47, 0, 0, 0], False),
    ],
)
def test_a_share_changes_because_of_those_who_do_it_or_of_the_others(
    came, did, by_others
):
    [change] = changes(came, {"quotation": did})
    assert change.by_others == by_others


def test_what_the_others_do_not_explain_is_told_first():
    done = {"quotation": QUOTES, "page": [0, 0, 0, 0, 290, 390, 500, 640]}
    first, then = changes(OPENS, done)
    assert (first.event, first.is_new, then.event) == ("page", True, "quotation")


@pytest.mark.parametrize(
    "search",
    [
        [24, 17, 19, 30, 28, 33],  # the same
        [24, 17, 19, 30, 28, 150],  # it has to last
        [40, 90, 30, 140, 50, 150],  # it goes up and down
        [0, 0, 0, 5, 3, 6],  # it is new, and nobody uses it
    ],
)
def test_most_things_do_not_change(search):
    assert changes(CAME, {"search": search}) == []


def test_the_largest_change_comes_first():
    done = {"search": [24, 17, 90, 131, 148, 150], "docs": [20, 14, 130, 200, 205, 214]}
    assert [change.event for change in changes(CAME, done)] == ["docs", "search"]

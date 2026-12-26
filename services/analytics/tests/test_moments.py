"""What is worth telling in a history: invented series, and what people would say."""

import pytest

from services.analytics.threads.moments import (
    Change,
    Moment,
    Part,
    changed,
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


def test_a_fall_lasts_or_is_the_last_news():
    assert told([500, 510, 495, 300, 310, 290]) == [("fall", 3, 3)]
    assert told([500, 510, 495, 505, 500, 300]) == [("fall", 5, 5)]
    assert told([500, 510, 495, 300, 505, 500]) == []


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


def _changed(done: dict[str, list[int]]) -> Change:
    change = changed(CAME, done)
    assert change
    return change


def test_a_habit_can_change():
    done = {
        "home": [160, 121, 126, 193, 201, 207],
        "search": [24, 17, 90, 131, 148, 150],
    }
    change = _changed(done)
    assert (change.event, change.since) == ("search", 2)


def test_what_is_new_needs_less():
    done = {"home": [160, 121, 126, 193, 201, 207], "export": [0, 0, 0, 24, 27, 25]}
    change = _changed(done)
    assert (change.event, change.since, change.is_new) == ("export", 3, True)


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
    assert changed(CAME, {"search": search}) is None


def test_the_largest_change_is_told():
    done = {"search": [24, 17, 90, 131, 148, 150], "docs": [20, 14, 130, 200, 205, 214]}
    assert _changed(done).event == "docs"

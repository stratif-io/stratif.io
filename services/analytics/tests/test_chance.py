"""What is worth telling of a group, and what chance can do.

The distances are those of the exact count: how many ways there are to choose these people.
"""

import pytest

from services.analytics.analyses.chance import Compared, differences

# 65 of 100 people, and 435 of the 900 others.
FAR = Compared(100, 65, 1_000, 500)


def test_chance_goes_this_far_less_than_once_in_a_hundred_times():
    close, further = Compared(100, 62, 1_000, 500), Compared(100, 63, 1_000, 500)
    assert differences([close]) == [0]
    assert differences([further]) == pytest.approx([2.65], abs=0.02)


def test_the_more_groups_are_looked_at_the_further_chance_goes():
    assert differences([FAR] * 3) == pytest.approx([3.07] * 3, abs=0.02)
    assert differences([FAR] * 30) == [0] * 30


def test_a_few_people_are_not_a_group():
    few = Compared(9, 9, 1_000, 500)
    assert differences([FAR, *[few] * 29]) == pytest.approx([3.07, *[0] * 29], abs=0.02)


def test_chance_does_more_when_hardly_anybody_reaches_the_goal():
    """Two of the three who do are in the same group: it happens 1 time in 70."""
    assert differences([Compared(26, 2, 362, 3)]) == [0]


def test_ten_people_can_be_enough():
    """One of them reaches the goal, where 49 of the 55 others do."""
    assert differences([Compared(10, 1, 65, 50)]) == pytest.approx([4.68], abs=0.02)


def test_two_groups_are_as_far_from_each_other():
    """To the last digit: else a rounding would choose which one is named."""
    phone, laptop = Compared(190, 180, 1_000, 615), Compared(810, 435, 1_000, 615)
    [one, other] = differences([phone, laptop])
    assert one == other > 8


def test_a_group_is_compared_with_the_others_not_with_everybody():
    """9% of nearly everybody, who are 9% too. None of the 300 others reaches the goal."""
    most, few = Compared(5_300, 490, 5_600, 490), Compared(300, 0, 5_600, 490)
    [one, other] = differences([most, few])
    assert one == other > 0


@pytest.mark.parametrize(
    ("share", "of_others", "is_told"),
    [
        # Five people more out of a hundred.
        (50, 55, True),
        (50, 54.9, False),
        (90, 95, True),
        (96, 98, False),
        # Or a fifth more people, when the percentages show it.
        (20, 24, True),
        (20, 23.9, False),
        (1, 2, True),
        (1, 1.9, False),
    ],
)
def test_what_is_worth_telling(share, of_others, is_told):
    """Chance does nothing here: there are a million people."""
    reached = round(share * 1_000)
    group = Compared(100_000, reached, 1_000_000, reached + round(of_others * 9_000))
    assert bool(differences([group])[0]) is is_told

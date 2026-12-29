"""Which group of a funnel goes further than the others, or not as far, and where."""

import pytest

from services.analytics.analyses.funnel import Going, Group, apart, rates


def told(*groups: tuple[str | None, list[int]]) -> list[tuple]:
    """What is said of the groups: ``told(("phone", [400, 200, 40]), …)``."""
    everybody = [sum(users) for users in zip(*(one[1] for one in groups), strict=True)]
    found = apart([Group(who, Going(some)) for who, some in groups], Going(everybody))
    return [(one["group"], one["from_step"], one["to_step"]) for one in found]


def test_a_group_that_stops_at_a_step_where_the_others_go_on():
    groups = ("phone", [400, 200, 80]), ("laptop", [600, 300, 270])
    # Both are as far from each other: the one that stops comes first.
    assert told(*groups) == [("phone", 2, 3), ("laptop", 2, 3)]


def test_a_group_that_goes_less_far_at_each_step():
    groups = ("phone", [400, 160, 64]), ("laptop", [600, 360, 216])
    assert told(*groups)[0] == ("phone", 1, 3)


def test_the_most_certain_comes_first():
    groups = (
        ("google", [500, 250]),
        ("newsletter", [200, 150]),
        (None, [300, 60]),
    )
    assert told(*groups) == [(None, 1, 2), ("newsletter", 1, 2)]


def test_a_large_group_is_not_hidden_by_itself():
    """40%, against 54% of the others. Of everybody it is 47%: they are half of them."""
    assert told(("phone", [700, 280]), ("laptop", [700, 378])) == [
        ("phone", 1, 2),
        ("laptop", 1, 2),
    ]


def test_with_many_steps_chance_has_more_places_to_look():
    """The same 68%, against 48% of the others: one way to look at, or five."""
    others = [(f"plan {n}", 100, 48 + n % 2) for n in range(9)]
    told_in = [
        told(
            ("phone", [*whole, 68]), *((who, [*whole, some]) for who, _, some in others)
        )
        for whole in ([100], [100] * 4)
    ]
    assert told_in == [[("phone", 1, 2)], []]


def test_three_times_as_many_go_on_when_few_do():
    """2% against 6%, from a visit to an order: about as many stop."""
    assert told(("web", [8_000, 480]), ("app", [4_000, 80])) == [
        ("app", 1, 2),
        ("web", 1, 2),
    ]


def test_a_small_group_that_is_far_from_the_others():
    first, *_ = told(("phone", [40, 4]), ("laptop", [1_000, 900]))
    assert first == ("phone", 1, 2)


@pytest.mark.parametrize(
    ("phone", "laptop"),
    [
        pytest.param([9, 0], [100, 90], id="too few people"),
        pytest.param([40_000, 20_000], [60_000, 32_400], id="only a bit less"),
        pytest.param([40_000, 80], [60_000, 360], id="hardly ever, both"),
        pytest.param([60, 21], [60, 33], id="chance can do it"),
        pytest.param([400, 0], [600, 0], id="nobody goes on"),
        pytest.param([0, 0], [600, 300], id="nobody is there"),
    ],
)
def test_groups_that_go_about_as_far(phone, laptop):
    assert told(("phone", phone), ("laptop", laptop)) == []


@pytest.mark.parametrize(
    ("phone", "went_on", "way"),
    [
        pytest.param([400, 240, 352], 192, (1, 2), id="more of them go through it"),
        pytest.param([400, 80, 336], 16, (2, 3), id="they stop after it"),
        pytest.param([400, 80, 144], 24, (1, 3), id="they stop, with or without it"),
    ],
)
def test_a_group_around_a_step_that_people_can_skip(phone, went_on, way):
    """600 others: 120 go through it, 96 of them go on, and 480 go straight."""
    groups = [
        Group("phone", Going(phone, [None, went_on, None])),
        Group("laptop", Going([600, 120, 576], [None, 96, None])),
    ]
    whole = [phone[0] + 600, phone[1] + 120, phone[2] + 576]
    first, *_ = apart(groups, Going(whole, [None, went_on + 96, None]))
    assert (first["group"], first["from_step"], first["to_step"]) == ("phone", *way)


def test_nobody_goes_on_from_a_step_where_nobody_came():
    [_, second, third] = rates(["Home", "Nope", "Buy"], Going([10, 0, 0]), [12, 0, 4])
    assert (second["step_conversion_rate"], second["dropoff_rate"]) == (0, 100)
    assert (third["step_conversion_rate"], third["dropoff_rate"]) == (0, 0)

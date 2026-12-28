"""Since when somebody that nobody had seen is new, and until when they can come back."""

from datetime import date, timedelta

import pytest

from services.analytics.breaks.arrivals import month_that_began, weeks_known
from services.analytics.breaks.weeks import DAY, WEEK, Weeks

LAST = date(2025, 3, 2)  # a Sunday


def came(*weeks: int) -> dict[date, int]:
    """So many people each day, in each of the last weeks."""
    first = LAST + DAY - len(weeks) * WEEK
    return {
        first + timedelta(at): weeks[at // 7]
        for at in range(7 * len(weeks))
        if weeks[at // 7]
    }


@pytest.mark.parametrize(("weeks", "count"), [(9, 0), (10, 1), (30, 21), (100, 52)])
def test_new_people_are_known_after_eight_weeks(weeks, count):
    """Before, most of them are only new for the history. Then they need a week more."""
    assert weeks_known(came(*[10] * weeks), LAST) == Weeks(LAST - WEEK, count)


@pytest.mark.parametrize(
    ("before", "count"),
    [
        pytest.param([1] + [0] * 20, 21, id="a test, or a wrong date"),
        pytest.param([20] * 20, 21, id="a few people tried it first"),
        pytest.param([40] * 20, 41, id="it grew"),
    ],
)
def test_the_history_starts_when_people_come_as_they_do_now(before, count):
    """Everybody else seems new when their events arrive, and comes back as usual."""
    assert weeks_known(came(*before, *[100] * 30), LAST).count == count


@pytest.mark.parametrize(
    ("ago", "until"),
    [
        pytest.param([5, 4, 3], LAST - 6 * DAY - WEEK, id="nothing was sent"),
        pytest.param([0], LAST - DAY - WEEK, id="nothing is sent any more"),
        pytest.param([13, 6], LAST - 14 * DAY - WEEK, id="two days"),
        pytest.param([27], LAST - 28 * DAY - WEEK, id="four weeks ago"),
        pytest.param([28], LAST - WEEK, id="long ago"),
        pytest.param([6, 34], LAST - 7 * DAY - WEEK, id="and a holiday before"),
        pytest.param(range(0, 210, 7), LAST - WEEK, id="nobody comes on a Sunday"),
        pytest.param(range(6, 210, 14), LAST - WEEK, id="nor on one Monday in two"),
    ],
)
def test_nobody_can_come_back_on_a_day_without_any_event(ago, until):
    people = came(*[10] * 30)
    for days in ago:
        del people[LAST - days * DAY]
    assert weeks_known(people, LAST).last == until


@pytest.mark.parametrize(
    ("last", "month"),
    [
        (date(2025, 4, 7), date(2025, 4, 1)),
        (date(2025, 4, 6), date(2025, 3, 1)),
        (date(2025, 1, 2), date(2024, 12, 1)),
    ],
)
def test_a_month_is_read_when_its_first_week_is_over(last, month):
    """Those who come back within a week have not all had the time to do it before."""
    assert month_that_began(last) == month


def test_a_day_that_no_week_has_is_left_out():
    """An engine can read a moment in another time zone, and put it a day away."""
    assert weeks_known({**came(*[10] * 30), LAST + DAY: 10}, LAST).count == 21


def test_nobody_comes_any_more():
    assert weeks_known({}, LAST) == Weeks(LAST - WEEK, 52)

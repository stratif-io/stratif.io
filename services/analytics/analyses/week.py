"""When people come: hour by hour, on each day of the week."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from math import sqrt
from statistics import median
from typing import NamedTuple

# An hour or a day stands out with this many times more people than usual, or fewer, and
# when chance cannot make it, in standard deviations.
APART, CERTAIN = 1.5, 3
WEEKS = 3  # at least, to say what a Monday is like


class Hour(NamedTuple):
    """An hour of the Mondays, of the Tuesdays... and how many times somebody came."""

    day: int  # 0 is Monday
    hour: int
    times: int
    # When something happened then, for the first time and for the last one.
    first: date
    last: date


@dataclass(frozen=True)
class Week:
    times: list[list[int]]
    # How many of these days had this hour, from the first event to the last one.
    known: list[list[int]]

    @classmethod
    def of(cls, hours: Sequence[Hour]) -> "Week":
        times = [[0] * 24 for _ in range(7)]
        for one in hours:
            times[one.day][one.hour] = one.times
        return cls(times, days_known(hours))

    def average(self, hour: int, days: Sequence[int] = range(7)) -> float | None:
        """The people of this hour, on one of these days. Nothing when none had it."""
        known = sum(self.known[day][hour] for day in days)
        return sum(self.times[day][hour] for day in days) / known if known else None

    def level(self, days: Sequence[int]) -> float:
        """The same, for all the hours together."""
        return sum(self.average(hour, days) or 0 for hour in range(24))

    def is_unusual(self, hour: int) -> bool:
        """Whether it has far more people than the others, or far fewer."""
        times, known = (
            sum(day[hour] for day in table) for table in (self.times, self.known)
        )
        an_hour = sum(map(sum, self.times)) / sum(map(sum, self.known))
        return stands_out(times, an_hour * known)

    def quiet_days(self) -> list[int]:
        """Those that have far fewer people than a usual one."""
        if min(map(min, self.known)) < WEEKS:
            return []
        usual = median(self.level([day]) for day in range(7))
        return [
            day
            for day in range(7)
            if self.level([day]) < usual
            and stands_out(sum(self.times[day]), usual * max(self.known[day]))
        ]

    def empty_hours(self) -> tuple[int, int]:
        """The longest time when nobody comes: the hour when it starts, and its length."""

        def length(start: int) -> int:
            after = ((start + n) % 24 for n in range(24))
            return next(
                (n for n, hour in enumerate(after) if self.average(hour) != 0), 24
            )

        longest = max(range(24), key=length)
        return longest, length(longest)


def days_known(hours: Sequence[Hour]) -> list[list[int]]:
    """Nobody knows what came before the first event, and this evening is not there yet."""
    first, last = min(one.first for one in hours), max(one.last for one in hours)
    start = min(one.hour for one in hours if one.first == first)
    end = max(one.hour for one in hours if one.last == last)
    length = (last - first).days + 1
    return [
        [
            len(range((day - first.weekday()) % 7, length, 7))
            - (day == first.weekday() and hour < start)
            - (day == last.weekday() and hour > end)
            for hour in range(24)
        ]
        for day in range(7)
    ]


def stands_out(number: float, usual: float) -> bool:
    more, less = max(number, usual), min(number, usual)
    return more >= APART * less and more - less >= CERTAIN * sqrt(usual)

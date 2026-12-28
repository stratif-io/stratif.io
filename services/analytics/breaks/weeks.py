"""The weeks that the search reads."""

from dataclasses import dataclass
from datetime import date, timedelta

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of

MOST = 26  # weeks: what comes before is no news
DAY, WEEK = timedelta(days=1), timedelta(days=7)


@dataclass(frozen=True)
class Weeks:
    """Seven days each, up to a day that is over: none of them is cut."""

    last: date
    count: int

    @classmethod
    def between(cls, first: date, last: date, most: int = MOST) -> "Weeks":
        """The last whole ones of these days, both included. There can be none."""
        return cls(last, max(0, min(most, ((last - first).days + 1) // 7)))

    @property
    def first(self) -> date:
        return self.start(0)

    @property
    def starts(self) -> list[date]:
        return [self.start(number) for number in range(self.count)]

    def start(self, number: int) -> date:
        """The first day of a week. The one after the last has not started."""
        return self.last + DAY - (self.count - number) * WEEK

    @property
    def _until_sunday(self) -> int:
        return 6 - self.last.weekday()

    def sql(self, asked: Asked, day: str) -> str:
        """SQL date: the same for all the days of a week."""
        return asked.db.first_day(
            "week", asked.db.add_days(day, str(self._until_sunday))
        )

    def at(self, monday: object) -> int | None:
        """The number of the week that this date stands for, if it is one of these.

        An engine can read a moment in another time zone, and put it a day away.
        """
        week = self.of_day(day_of(monday) - self._until_sunday * DAY)
        return week if 0 <= week < self.count else None

    def of_day(self, day: date) -> int:
        return (day - self.first).days // 7

"""Who comes, when, and what they do: the settings of apps/event-simulator.

The formulas are there, in ``src/model/``, for people to play with. This only
draws users who follow them.
"""

from __future__ import annotations

import math
import random
from collections.abc import Callable
from dataclasses import dataclass
from itertools import pairwise
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

INVITE_DAYS = 7
# A story is told in 90 days, and its last day is today.
STORY_DAYS = 90

Share = Annotated[float, Field(ge=0, le=1)]


class Moment(BaseModel):
    """Something that happens to the product: a campaign, an outage..."""

    model_config = ConfigDict(frozen=True)

    # Multiplies new users, their day-1 churn, or everyone's usage frequency.
    # ``leaving`` is a share of all users who leave each day.
    effect: Literal["arrivals", "newcomers", "activity", "leaving"]
    day: int = Field(ge=0)
    days: int = Field(ge=1)
    strength: float = Field(ge=0)


class Step(BaseModel):
    """One step of a session. The last one is what the product hopes for."""

    model_config = ConfigDict(frozen=True)

    event: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]*$")
    # Chance of going on to the next step, once done with this one.
    next: Share
    # Chance of doing the same event again.
    again: float = Field(ge=0, le=0.95)


def _rows(model: type[BaseModel]) -> BeforeValidator:
    """Reads ``a:1:2,b:3:4``, as written in a link."""

    def read(value: Any) -> Any:
        if not isinstance(value, str):
            return value
        names = list(model.model_fields)
        rows = [row.split(":") for row in value.split(",") if row]
        return [dict(zip(names, row, strict=False)) for row in rows]

    return BeforeValidator(read)


@dataclass(frozen=True)
class Day:
    """What the calendar makes of one day."""

    # Multiplies new users.
    arrivals: float
    # Share of the new users of that day who never return.
    leave: float
    # Chance that a user who stays is active.
    activity: float
    # Chance that a moment makes a user leave, whoever they are.
    leaving: float


class Scenario(BaseModel):
    """Named as in the link of a page, so that a link can be pasted as it is."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    # Users who find the product by themselves, compared with those invited.
    arrivals: float = Field(gt=0)
    # K-factor: users that each new user brings, INVITE_DAYS later.
    invites: float = Field(ge=0, le=2)
    # Share of new users who leave after the first day.
    leave: Share
    # How different users are: 0, all alike. Near 1, all or nothing.
    difference: float = Field(ge=0, lt=1)
    # Share of days on which a user who stays is active.
    activity: float = Field(gt=0, le=1)
    # Usage frequency on weekends, compared with weekdays.
    weekend: float = Field(ge=0, le=2)
    # Sessions of an active day, on average.
    sessions: float = Field(ge=1, le=10)
    moments: Annotated[tuple[Moment, ...], _rows(Moment)]
    journey: Annotated[tuple[Step, ...], _rows(Step), Field(min_length=1)]

    def calendar(self, days: int, first_weekday: int) -> list[Day]:
        """The days to draw. ``first_weekday`` is 0 for a Monday."""
        return [
            self._day(day + STORY_DAYS - days, (first_weekday + day) % 7)
            for day in range(days)
        ]

    def _day(self, day: int, weekday: int) -> Day:
        def strengths(effect: str) -> list[float]:
            return [
                moment.strength
                for moment in self.moments
                if moment.effect == effect
                and moment.day <= day < moment.day + moment.days
            ]

        weekend = self.weekend if weekday >= 5 else 1
        return Day(
            arrivals=math.prod(strengths("arrivals")),
            leave=min(1, self.leave * math.prod(strengths("newcomers"))),
            activity=min(1, self.activity * weekend * math.prod(strengths("activity"))),
            leaving=1 - math.prod(1 - share for share in strengths("leaving")),
        )

    def draw_new_users(self, rng: random.Random, days: int, users: int) -> list[int]:
        """New users of each day, ``users`` of them in all, give or take chance."""
        factors = [day.arrivals for day in self.calendar(days, first_weekday=0)]
        total = sum(self._new_users(factors, 1, lambda mean: mean))
        if total == 0:
            return [0] * days
        drawn = self._new_users(factors, users / total, lambda mean: poisson(rng, mean))
        return [int(count) for count in drawn]

    def _new_users(
        self, factors: list[float], scale: float, draw: Callable[[float], float]
    ) -> list[float]:
        users: list[float] = []
        for day, factor in enumerate(factors):
            inviters = users[day - INVITE_DAYS] if day >= INVITE_DAYS else 0
            users.append(
                draw(self.arrivals * scale * factor)
                + draw(self.invites * inviters * factor)
            )
        return users

    def draw_active_days(
        self, rng: random.Random, joined: int, calendar: list[Day]
    ) -> list[int]:
        """Days on which a user who signs up on ``joined`` comes."""
        gone = joined + self._draw_lifetime(rng, calendar[joined].leave)
        active = [joined]
        for number, day in enumerate(calendar[joined + 1 :], joined + 1):
            if number >= gone or (day.leaving and rng.random() < day.leaving):
                break
            if rng.random() < day.activity:
                active.append(number)
        return active

    def _draw_lifetime(self, rng: random.Random, leave: float) -> float:
        """Days until they are gone, 1 for those who never return."""
        leaving = leave
        if self.difference > 0 and 0 < leave < 1:
            size = (1 - self.difference) / self.difference
            leaving = rng.betavariate(leave * size, (1 - leave) * size)
        if leaving <= 0:
            return math.inf
        if leaving >= 1:
            return 1
        return int(math.log(1 - rng.random()) / math.log1p(-leaving)) + 1

    def draw_session_count(self, rng: random.Random) -> int:
        """An active day has at least one session, or it would not be one."""
        return 1 + poisson(rng, self.sessions - 1)

    def draw_session(self, rng: random.Random) -> list[str]:
        """The events of one session, in order."""
        events: list[str] = []
        for step, following in pairwise((*self.journey, None)):
            assert step
            events.append(step.event)
            while rng.random() < step.again:
                events.append(step.event)
            if following is None or rng.random() >= step.next:
                break
        return events


def poisson(rng: random.Random, mean: float) -> int:
    """How many of many unlikely things happen, when ``mean`` are expected."""
    if mean > 30:
        return max(0, round(rng.gauss(mean, math.sqrt(mean))))
    # The time between two of them is exponential: count those before 1.
    count, time = 0, rng.expovariate(1)
    while time <= mean:
        count, time = count + 1, time + rng.expovariate(1)
    return count

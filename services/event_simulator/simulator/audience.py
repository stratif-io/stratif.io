"""Who comes, and when, from the settings of the pages of apps/event-simulator.

The formulas are there, in ``src/model/``. This only draws users that follow
them: nothing here is computed twice.
"""

from __future__ import annotations

import math
import random
from urllib.parse import parse_qsl

from pydantic import BaseModel, ConfigDict, Field

from services.event_simulator.simulator.cohort import _poisson

INVITE_DAYS = 7


class Audience(BaseModel):
    """Named as in the link of a page, so that a link can be pasted as it is."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    # Users who find the product by themselves, each day.
    arrivals: float = Field(gt=0)
    # K-factor: users that each new user brings, INVITE_DAYS later.
    invites: float = Field(ge=0, le=2)
    # Share of new users who leave after the first day.
    leave: float = Field(ge=0, le=1)
    # How different users are: 0, all alike. Near 1, all or nothing.
    difference: float = Field(ge=0, lt=1)
    # Share of days on which a user who stays is active.
    activity: float = Field(gt=0, le=1)

    @classmethod
    def from_link(cls, link: str) -> Audience:
        """``arrivals=20&invites=0.2&...``, alone or at the end of an address."""
        return cls.model_validate(dict(parse_qsl(link.rpartition("?")[2])))

    def draw_new_users(self, rng: random.Random, days: int) -> list[int]:
        """New users of each day, invited ones included."""
        users: list[int] = []
        for day in range(days):
            inviters = users[day - INVITE_DAYS] if day >= INVITE_DAYS else 0
            users.append(
                _poisson(rng, self.arrivals) + _poisson(rng, self.invites * inviters)
            )
        return users

    def draw_active_days(self, rng: random.Random, joined: int, days: int) -> list[int]:
        """Days, before ``days``, on which a user who joins on ``joined`` comes."""
        gone = joined + self._draw_lifetime(rng)
        later = (day for day in range(joined + 1, days) if day < gone)
        return [joined, *(day for day in later if rng.random() < self.activity)]

    def _draw_lifetime(self, rng: random.Random) -> float:
        """Days until they are gone, 1 for those who never return."""
        leaving = self.leave
        if self.difference > 0 and 0 < leaving < 1:
            size = (1 - self.difference) / self.difference
            leaving = rng.betavariate(leaving * size, (1 - leaving) * size)
        if leaving <= 0:
            return math.inf
        if leaving >= 1:
            return 1
        return int(math.log(1 - rng.random()) / math.log1p(-leaving)) + 1

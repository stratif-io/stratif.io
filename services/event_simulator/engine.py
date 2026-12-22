"""Turns a scenario into events, user after user."""

from __future__ import annotations

import math
import random
from collections.abc import Iterator
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from services.event_simulator.people import (
    REFERRERS,
    draw_person,
    draw_server,
    pick,
)
from services.event_simulator.scenario import Scenario

INSERT_BATCH_SIZE = 5000

# When people come, hour after hour: on weekdays, and on weekends.
HOURS: dict[str, tuple[list[float], list[float]]] = {
    "shopping": (
        [
            0.1,
            0.05,
            0.03,
            0.03,
            0.05,
            0.1,
            0.2,
            0.4,
            0.6,
            0.8,
            0.9,
            1.0,
            1.0,
            0.9,
            0.8,
            0.7,
            0.7,
            0.8,
            1.0,
            1.1,
            1.1,
            1.0,
            0.7,
            0.4,
        ],
        [
            0.2,
            0.1,
            0.05,
            0.05,
            0.05,
            0.1,
            0.2,
            0.3,
            0.5,
            0.8,
            1.0,
            1.1,
            1.1,
            1.1,
            1.0,
            0.9,
            0.8,
            0.8,
            0.9,
            1.0,
            1.0,
            0.9,
            0.6,
            0.3,
        ],
    ),
    "office": (
        [
            0.02,
            0.01,
            0.01,
            0.01,
            0.02,
            0.05,
            0.1,
            0.3,
            0.7,
            1.0,
            1.0,
            0.9,
            0.7,
            0.9,
            1.0,
            1.0,
            0.9,
            0.8,
            0.5,
            0.3,
            0.2,
            0.1,
            0.05,
            0.03,
        ],
        [
            0.05,
            0.03,
            0.02,
            0.02,
            0.03,
            0.05,
            0.08,
            0.1,
            0.12,
            0.12,
            0.12,
            0.1,
            0.1,
            0.1,
            0.1,
            0.1,
            0.1,
            0.1,
            0.1,
            0.08,
            0.07,
            0.06,
            0.05,
            0.05,
        ],
    ),
    "evening": (
        [
            0.1,
            0.05,
            0.03,
            0.02,
            0.03,
            0.05,
            0.1,
            0.2,
            0.3,
            0.4,
            0.4,
            0.4,
            0.5,
            0.5,
            0.5,
            0.6,
            0.7,
            0.9,
            1.0,
            1.1,
            1.1,
            1.0,
            0.8,
            0.4,
        ],
        [
            0.2,
            0.1,
            0.05,
            0.03,
            0.03,
            0.05,
            0.1,
            0.2,
            0.4,
            0.6,
            0.7,
            0.8,
            0.8,
            0.8,
            0.8,
            0.8,
            0.9,
            1.0,
            1.1,
            1.1,
            1.1,
            1.0,
            0.8,
            0.5,
        ],
    ),
    "always": (
        [
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
        ],
        [
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
            1.0,
        ],
    ),
}


def generate(
    scenario: Scenario,
    hours: str,
    users: int,
    days: int,
    seed: int,
    today: date | None = None,
) -> Iterator[list[tuple]]:
    """Batches of events, from ``days`` ago until yesterday, in UTC.

    The same seed gives the same people and the same events.
    """
    rng = random.Random(seed)
    first_day = (today or datetime.now(UTC).date()) - timedelta(days=days)
    calendar = scenario.calendar(days, first_day.weekday())

    batch: list[tuple] = []
    for joined, count in enumerate(scenario.draw_new_users(rng, days, users)):
        for _ in range(count):
            person = draw_person(rng)
            for number in scenario.draw_active_days(rng, joined, calendar):
                day = first_day + timedelta(days=number)
                for _ in range(scenario.draw_session_count(rng)):
                    start = _draw_start(rng, day, hours, person["context"]["timezone"])
                    batch += _draw_events(rng, scenario, person, start, number > joined)
            if len(batch) >= INSERT_BATCH_SIZE:
                yield batch
                batch = []
    if batch:
        yield batch


def _draw_start(rng: random.Random, day: date, hours: str, zone: str) -> datetime:
    """An hour of their own country, on this very day in UTC.

    A session that changed day would blur the retention that people measure.
    """
    weights = HOURS[hours][day.weekday() >= 5]
    local = time(
        rng.choices(range(24), weights=weights)[0],
        rng.randint(0, 59),
        rng.randint(0, 59),
        tzinfo=ZoneInfo(zone),
    )
    utc = datetime.combine(day, local).astimezone(UTC)
    return datetime.combine(day, utc.timetz())


def _draw_events(
    rng: random.Random,
    scenario: Scenario,
    person: dict,
    start: datetime,
    returning: bool,
) -> list[tuple]:
    properties = {
        "session_id": f"{person['id']}_{rng.getrandbits(24):06x}",
        "is_returning_user": returning,
    }
    context = person["context"] | {"referrer": pick(rng, REFERRERS)}
    events = []
    when = start
    for event in scenario.draw_session(rng):
        events.append(
            (
                person["id"],
                event,
                when,
                properties,
                draw_server(rng, context["country"]),
                person["traits"],
                context,
            )
        )
        # Twenty seconds between two events, sometimes much more.
        pause = timedelta(seconds=math.exp(rng.gauss(3.0, 1.2)))
        if (when + pause).date() == when.date():
            when += pause
    return events

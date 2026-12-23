"""Turns a scenario into events, user after user."""

from __future__ import annotations

import json
import math
import random
from collections.abc import Iterator
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from services.event_simulator.people import (
    REFERRERS,
    draw_person,
    draw_server,
    pick,
)
from services.event_simulator.scenario import Scenario

INSERT_BATCH_SIZE = 5000

# When people come, hour after hour, on "weekday" and "weekend". The pages of
# apps/event-simulator read it too.
HOURS: dict[str, dict[str, list[float]]] = json.loads(
    Path(__file__).with_name("hours.json").read_text(encoding="utf-8")
)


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
            someone = scenario.draw_someone(rng)
            for number in scenario.draw_active_days(rng, joined, calendar):
                day = first_day + timedelta(days=number)
                for _ in range(scenario.draw_session_count(rng)):
                    start = _draw_start(rng, day, hours, person["context"]["timezone"])
                    batch += _draw_events(rng, someone, person, start, number > joined)
            if len(batch) >= INSERT_BATCH_SIZE:
                yield batch
                batch = []
    if batch:
        yield batch


def _draw_start(rng: random.Random, day: date, hours: str, zone: str) -> datetime:
    """An hour of their own country, on this very day in UTC.

    A session that changed day would blur the retention that people measure.
    """
    weights = HOURS[hours]["weekend" if day.weekday() >= 5 else "weekday"]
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

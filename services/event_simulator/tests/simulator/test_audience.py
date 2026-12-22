"""The seeder draws the users that the pages of apps/event-simulator describe."""

from __future__ import annotations

import random
from collections import defaultdict

import pytest
from pydantic import ValidationError

from services.event_simulator.seeder import BaseSeeder, SeedConfig
from services.event_simulator.simulator import Engine, SimulationConfig
from services.event_simulator.simulator.audience import Audience
from services.event_simulator.simulator.config import ScaleOverride
from services.event_simulator.simulator.markov import MarkovConfig, MarkovEvent

LINK = "arrivals=20&invites=0.2&leave=0.3&difference=0.5&activity=0.6"
PAGE = Audience(arrivals=20, invites=0.2, leave=0.3, difference=0.5, activity=0.6)


@pytest.mark.parametrize(
    "link", [LINK, f"?{LINK}", f"http://localhost:5180/active-users?{LINK}"]
)
def test_reads_the_settings_of_a_link(link):
    assert Audience.from_link(link) == PAGE


@pytest.mark.parametrize(
    "link",
    [
        "",
        "arrivals=20",
        LINK.replace("leave", "leaves"),
        LINK.replace("leave=0.3", "leave=3"),
        LINK.replace("arrivals=20", "arrivals=many"),
    ],
)
def test_refuses_a_link_it_would_misread(link):
    with pytest.raises(ValidationError):
        Audience.from_link(link)


# The numbers below are those the pages show for these settings.


def test_retention_is_that_of_the_page():
    rng = random.Random(1)
    users = [PAGE.draw_active_days(rng, 0, 31) for _ in range(50_000)]
    shares = [sum(day in days for days in users) / len(users) for day in (0, 1, 7, 30)]
    assert shares == pytest.approx([1, 0.420, 0.254, 0.166], abs=0.01)


def test_new_users_are_those_of_the_page():
    audience = PAGE.model_copy(update={"arrivals": 20_000, "invites": 0.5})
    users = audience.draw_new_users(random.Random(1), 15)
    assert [users[6], users[7], users[14]] == pytest.approx(
        [20_000, 30_000, 35_000], rel=0.03
    )


def test_users_who_are_all_alike_and_faithful_come_every_day():
    faithful = Audience(arrivals=1, invites=0, leave=0, difference=0, activity=1)
    assert faithful.draw_active_days(random.Random(1), 3, 6) == [3, 4, 5]


def test_users_who_all_leave_come_once():
    fickle = Audience(arrivals=1, invites=0, leave=1, difference=0, activity=1)
    assert fickle.draw_active_days(random.Random(1), 3, 6) == [3]


class _Seeder(BaseSeeder):
    def seed(self):
        return {}

    def _create_events_table(self):
        pass

    def _insert_events(self, events):
        pass


def _days_by_user(audience: Audience, days: int) -> dict[str, set]:
    config = SimulationConfig(
        name="test",
        axes={"growth": "explosive", "stickiness": "one_shot"},
        audience=audience,
        markov=MarkovConfig(
            events=[MarkovEvent(name="PageView")],
            start={"PageView": 1.0},
            transitions={"PageView": {"[end]": 1.0}},
        ),
        scale_config=ScaleOverride(total_users=5, window_days=days),
        random_seed=1,
    )
    seen = defaultdict(set)
    for batch in Engine(config, _Seeder(config=SeedConfig())).run():
        for event in batch:
            seen[event[0]].add(event[2].date())
    return seen


def test_every_active_day_has_events_on_that_very_day():
    """Whatever the time zone of the user, and their taste for sessions."""
    faithful = Audience(arrivals=30, invites=0, leave=0, difference=0, activity=1)
    seen = _days_by_user(faithful, 10)
    last = max(max(days) for days in seen.values())
    gaps = [days for days in seen.values() if len(days) != (last - min(days)).days + 1]
    assert len(seen) > 200
    assert gaps == []

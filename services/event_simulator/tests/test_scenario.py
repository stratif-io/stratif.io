"""The seeder draws the users that the pages of apps/event-simulator describe."""

import random

import pytest
from pydantic import ValidationError

from services.event_simulator.scenario import Scenario
from services.event_simulator.seeder import SeedConfig
from services.event_simulator.stories import STORIES, load_scenario

CALM = load_scenario(
    "online_store",
    "days=90&leave=0.3&difference=0.5&activity=0.6&invites=0&sessions=1&moments=&weekend=1",
)


def active_days(scenario: Scenario, joined=0, days=90, users=20_000):
    rng = random.Random(1)
    calendar = scenario.calendar(days, first_weekday=0)
    return [scenario.draw_active_days(rng, joined, calendar) for _ in range(users)]


def share(users: list[list[int]], day: int) -> float:
    return sum(day in days for days in users) / len(users)


def test_every_story_can_be_drawn():
    assert len(STORIES) == 9
    for story in STORIES:
        scenario = load_scenario(story)
        assert sum(scenario.draw_new_users(random.Random(1), 90, 1000)) > 0


@pytest.mark.parametrize(
    "link",
    [
        "leave=0.1",
        "?leave=0.1",
        "http://localhost:5180/play?story=netflix&people=10&leave=0.1",
    ],
)
def test_a_link_changes_what_it_names_and_nothing_else(link):
    story = load_scenario("netflix")
    assert load_scenario("netflix", link) == story.model_copy(update={"leave": 0.1})


def test_a_link_names_its_story():
    assert load_scenario(None, "story=tinder") == load_scenario("tinder")


@pytest.mark.parametrize(
    "link",
    [
        "leaves=0.3",
        "leave=3",
        "days=many",
        "moments=arrivals:1:2",
        "moments=war:1:2:3",
        "journey=Bad name:0.5:0",
        "journey=Open:1:0,Look:1:0,Buy:0.8:0:0.4",
    ],
)
def test_refuses_a_link_it_would_misread(link):
    with pytest.raises(ValidationError):
        load_scenario("netflix", link)


# The numbers below are those the pages show for the same settings.


def test_retention_is_that_of_the_page():
    users = active_days(CALM, users=50_000)
    assert [share(users, day) for day in (0, 1, 7, 30)] == pytest.approx(
        [1, 0.420, 0.254, 0.166], abs=0.01
    )


def test_weekends_change_the_usage_frequency():
    faithful = {"leave": 0, "activity": 0.8, "weekend": 0.5}
    users = active_days(CALM.model_copy(update=faithful))
    assert [share(users, day) for day in (4, 5, 6, 7)] == pytest.approx(
        [0.8, 0.4, 0.4, 0.8], abs=0.02
    )


def test_an_outage_empties_its_days_only():
    users = active_days(
        load_scenario(None, "leave=0&activity=1&moments=activity:3:2:0&days=90")
    )
    assert [share(users, day) for day in (2, 3, 4, 5)] == [1, 0, 0, 1]


def test_an_exodus_takes_its_share_of_everyone():
    users = active_days(
        load_scenario(None, "leave=0&activity=1&moments=leaving:3:1:0.5&days=90")
    )
    assert [share(users, day) for day in (2, 3, 9)] == pytest.approx(
        [1, 0.5, 0.5], abs=0.02
    )


def test_a_better_onboarding_only_helps_newcomers():
    scenario = load_scenario(
        None, "leave=0.4&activity=1&moments=newcomers:10:80:0&days=90"
    )
    before, after = (active_days(scenario, joined) for joined in (9, 10))
    assert share(before, 10) == pytest.approx(0.6, abs=0.02)
    assert share(after, 11) == 1


@pytest.mark.parametrize("story", STORIES)
def test_draws_as_many_users_as_asked_whatever_the_growth(story):
    scenario = load_scenario(story)
    users = scenario.draw_new_users(random.Random(1), scenario.days, 400)
    assert sum(users) == pytest.approx(400, rel=0.15)


def test_invited_users_come_a_week_later():
    scenario = CALM.model_copy(update={"invites": 0.5})
    users = scenario.draw_new_users(random.Random(1), 15, 385_000)
    # 20, 30 and 35 on the page, for 385 users in 15 days.
    assert [users[6], users[7], users[14]] == pytest.approx(
        [20_000, 30_000, 35_000], rel=0.03
    )


def test_a_story_has_its_own_length():
    assert load_scenario("netflix").days == 728
    assert SeedConfig(seed_story="netflix").days == 728
    assert SeedConfig(seed_story="netflix", seed_settings="days=60").days == 60
    assert SeedConfig(seed_story="netflix", seed_days=30).days == 30


@pytest.mark.parametrize(("days", "start"), [(90, 75), (30, 15), (730, 715)])
def test_the_story_ends_today(days, start):
    """Its moments stay in sight, however long the history before it."""
    scenario = CALM.model_copy(
        update={"moments": load_scenario("online_store").moments, "days": 364}
    )
    users = scenario.draw_new_users(random.Random(1), days, days * 1000)
    peak = max(range(days), key=users.__getitem__)
    assert start <= peak < start + 5


def test_sessions_follow_the_journey():
    rng = random.Random(1)
    sessions = [CALM.draw_session(rng) for _ in range(50_000)]
    reach = [
        sum(step.event in session for session in sessions) / len(sessions)
        for step in CALM.journey
    ]
    views = sum(session.count("PageView") for session in sessions) / len(sessions)
    assert reach == pytest.approx([1, 0.5, 0.075, 0.035, 0.021], abs=0.003)
    assert views == pytest.approx(1 / 0.7, abs=0.02)


def test_a_session_can_start_over_from_its_second_step():
    """Lose and play again: 0.1 of sharing on each try, so 0.2 in all."""
    scenario = load_scenario(None, "journey=Open:1:0,Play:1:0,Lose:0.1:0:0.5,Share:0:0")
    rng = random.Random(1)
    sessions = [scenario.draw_session(rng) for _ in range(50_000)]
    shared = sum("Share" in session for session in sessions) / len(sessions)
    games = sum(session.count("Play") for session in sessions) / len(sessions)
    assert shared == pytest.approx(0.2, abs=0.01)
    assert games == pytest.approx(2, abs=0.05)


def test_whales_buy_most_and_the_average_stays():
    """The page draws the same: apps/event-simulator/src/model/journey.ts."""
    game = "journey=Open:1:0,Play:1:0,Lose:0.02:0:0.5,Buy:0:0"

    def bought(whales: float) -> list[int]:
        scenario = load_scenario(None, f"{game}&whales={whales}")
        rng = random.Random(1)
        players = [scenario.draw_someone(rng) for _ in range(3000)]
        return sorted(
            sum("Buy" in player.draw_session(rng) for _ in range(50))
            for player in players
        )

    alike, different = bought(0), bought(0.4)
    assert sum(different) == pytest.approx(sum(alike), rel=0.15)
    assert sum(alike[-90:]) / sum(alike) < 0.15
    assert sum(different[-90:]) / sum(different) > 0.4


def test_a_crowd_of_equals_costs_no_luck():
    """Stories without whales keep the same events for the same seed."""
    rng = random.Random(1)
    assert CALM.draw_someone(rng) is CALM
    assert rng.random() == random.Random(1).random()

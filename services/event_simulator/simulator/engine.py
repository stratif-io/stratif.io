"""Simulation engine — cohort-based arrival + per-user journey loop.

Flow per ``run()``:
  1. seed + build SimulationState
  2. apply every axis declared in config.axes (mutates state)
  3. create MarkovRunner from config.markov
  4. generate users by day (Poisson around arrival_curve(day)); each user
     gets an archetype + a lifetime via hazard_curve
     (an ``audience`` replaces both draws, see audience.py)
  5. for each user day, sample session count, call markov_runner.build_session,
     collect event tuples
  6. yield batches of size INSERT_BATCH_SIZE
"""

from __future__ import annotations

import math
import random
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from services.event_simulator.seeder import COUNTRIES, INSERT_BATCH_SIZE
from services.event_simulator.simulator.anomalies import (
    arrivals_multiplier,
    parse_anomalies,
)
from services.event_simulator.simulator.axes._defaults import default_axis_registry
from services.event_simulator.simulator.cohort import (
    assign_user_archetype,
    sample_daily_session_count,
)
from services.event_simulator.simulator.cohort_model import active_days_for_user
from services.event_simulator.simulator.config import SimulationConfig
from services.event_simulator.simulator.markov import MarkovRunner
from services.event_simulator.simulator.protocols import SimulationState
from services.event_simulator.simulator.realism.time_curves import (
    get_dow_weights,
    get_hour_weights,
)
from services.event_simulator.simulator.realism.timezones import build_session_start

if TYPE_CHECKING:
    from services.event_simulator.seeder import BaseSeeder


def _weighted_choice(
    rng: random.Random, items_and_weights: list[tuple[str, float]]
) -> str:
    items = [iw[0] for iw in items_and_weights]
    weights = [iw[1] for iw in items_and_weights]
    return rng.choices(items, weights=weights, k=1)[0]


def _country_and_city(
    rng: random.Random, allowed: set[str] | None = None
) -> tuple[str, str, dict]:
    items = [
        (code, data["weight"])
        for code, data in COUNTRIES.items()
        if allowed is None or code in allowed
    ]
    if not items:
        raise ValueError(f"no countries match geography filter {allowed!r}")
    country_code = _weighted_choice(rng, items)
    country_data = COUNTRIES[country_code]
    city = rng.choice(country_data["cities"])
    return country_code, city, country_data


def _poisson(rng: random.Random, lam: float) -> int:
    """Poisson sampler.

    Uses Knuth's algorithm for small λ; switches to a Gaussian approximation
    for λ > 30 because ``math.exp(-λ)`` underflows to 0 around λ ≈ 709, which
    turns Knuth's loop into an infinite spin. Normal(λ, √λ) is a well-known
    and accurate approximation for Poisson at those scales.
    """
    if lam <= 0:
        return 0
    if lam > 30:
        return max(0, int(rng.gauss(lam, math.sqrt(lam)) + 0.5))
    limit = math.exp(-lam)
    k = 0
    p = 1.0
    while True:
        k += 1
        p *= rng.random()
        if p < limit:
            return k - 1


class Engine:
    def __init__(self, config: SimulationConfig, base_seeder: BaseSeeder) -> None:
        self.config = config
        self.base_seeder = base_seeder

    def run(self) -> Iterator[list[tuple]]:
        """Yield batches of event tuples for the dialect seeder to insert."""
        scale = self.config.resolved_scale()
        state = SimulationState(
            random_seed=self.config.random_seed or 0,
            total_users=scale.total_users,
            window_days=scale.window_days,
            now=datetime.now(UTC),
        )

        # Plumb anomalies + per-axis tuning blocks from config to state so
        # axes (inside the loop below) can read them.
        state.anomalies = list(self.config.events)
        state.growth_config = (
            dict(self.config.growth_config) if self.config.growth_config else None
        )

        # Apply every axis declared in the preset. Unknown axes are silently
        # ignored — this lets preset YAMLs declare future axes without breaking today.
        axis_reg = default_axis_registry()
        for axis_name, axis_value in self.config.axes.items():
            try:
                axis = axis_reg.get(axis_name)
            except KeyError:
                continue
            axis.apply(axis_value, state)

        markov_runner = MarkovRunner(self.config.markov)

        parsed_anomalies = parse_anomalies(
            state.anomalies, state.now, state.window_days
        )

        # Sample per-day arrivals (Poisson around the arrival curve).
        day_0 = state.now - timedelta(days=state.window_days)
        # Determine the per-day base rate.
        # Goal-driven mode: total_users is set → spread evenly across window.
        # Rate-driven mode: starting_rate is set → use it directly as day-0 rate.
        if state.total_users is not None:
            _base_rate: float = state.total_users / state.window_days
        else:
            # Rate-driven: growth axis sets arrival_curve as a shape multiplier;
            # starting_rate is the absolute day-0 arrivals/day baseline.
            _base_rate = float(scale.starting_rate or 1.0)

        _raw_arrival_curve = state.arrival_curve
        if _raw_arrival_curve is not None:
            arrival_curve = lambda d, _c=_raw_arrival_curve, _b=_base_rate: _b * _c(d)  # noqa: E731
        else:
            arrival_curve = lambda d, _b=_base_rate: _b  # noqa: E731

        rng = random.Random(self.config.random_seed or 0)

        dow_weights = (
            state.dow_weights
            if state.dow_weights is not None
            else get_dow_weights("generic")
        )
        audience = self.config.audience
        new_users = (
            audience.draw_new_users(rng, state.window_days) if audience else None
        )
        users_by_day: dict[int, list[dict]] = {}
        for d in range(state.window_days):
            local_date_d = (day_0 + timedelta(days=d)).date()
            dow_mult = dow_weights[local_date_d.weekday()]
            if state.calendar_multiplier is not None:
                cal_mult = state.calendar_multiplier(local_date_d)
            else:
                cal_mult = 1.0
            anomaly_mult = arrivals_multiplier(parsed_anomalies, local_date_d)
            lam = arrival_curve(d) * dow_mult * cal_mult * anomaly_mult
            n = new_users[d] if new_users else _poisson(rng, lam)
            day_users: list[dict] = []
            for _ in range(n):
                country, city, country_data = _country_and_city(
                    rng, state.allowed_countries
                )
                user = {
                    "id": str(uuid.uuid4()),
                    "country": country,
                    "city": city,
                    "timezone": country_data["timezone"],
                    "currency": country_data["currency"],
                    "device_type": "Desktop",
                    "browser": "Chrome",
                    "os": "macOS",
                    "screen_resolution": "1920x1080",
                    "is_returning": rng.random() < 0.40,
                    "is_power_user": False,
                    "browser_only": False,
                    "completed_purchase": False,
                    "sessions": [],
                    "traits": self.base_seeder._generate_traits(country),
                    "_archetype": assign_user_archetype(rng),
                    "_acquisition_day": d,
                }
                if state.hazard_curve is not None:
                    user["_lifetime"] = state.hazard_curve(rng)
                else:
                    user["_lifetime"] = state.window_days
                day_users.append(user)
            users_by_day[d] = day_users

        batch: list[tuple] = []
        for d, users in users_by_day.items():
            for user in users:
                if audience is not None:
                    active_days = audience.draw_active_days(rng, d, state.window_days)
                elif state.retention_params is not None:
                    active_days = active_days_for_user(
                        rng, state.retention_params, d, state.window_days
                    )
                else:
                    last_active_day = min(d + user["_lifetime"], state.window_days - 1)
                    active_days = list(range(d, last_active_day + 1))
                for active_d in active_days:
                    raw_count = sample_daily_session_count(
                        rng, user["_archetype"], active_d - d
                    )
                    # An active day without any session would not be one.
                    session_count = max(
                        1 if audience else 0,
                        round(raw_count * state.session_freq_multiplier),
                    )
                    for _ in range(session_count):
                        local_date = (day_0 + timedelta(days=active_d)).date()
                        is_weekend = local_date.weekday() >= 5
                        if (
                            state.hour_weights_weekday is not None
                            and state.hour_weights_weekend is not None
                        ):
                            hour_weights = (
                                state.hour_weights_weekend
                                if is_weekend
                                else state.hour_weights_weekday
                            )
                        else:
                            hour_weights = get_hour_weights(
                                "generic", is_weekend=is_weekend
                            )
                        session_start = build_session_start(
                            rng, local_date, hour_weights, user["timezone"]
                        )
                        if audience is not None:
                            # The hour of their country, but on this very day in
                            # UTC: a day is what retention is counted in.
                            session_start = datetime.combine(
                                local_date, session_start.timetz()
                            )
                        events = markov_runner.build_session(
                            user, session_start, state, rng
                        )
                        batch.extend(events)
                        if len(batch) >= INSERT_BATCH_SIZE:
                            yield batch
                            batch = []
        if batch:
            yield batch

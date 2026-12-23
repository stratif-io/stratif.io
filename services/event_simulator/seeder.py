"""What every seeder shares: its settings, and the loop that writes the events.

Each database has its own way to create the table and insert into it, in
``seeder_<database>.py``.
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

from pydantic_settings import BaseSettings, SettingsConfigDict

from services.event_simulator.connections_config import OWNED_PREFIX
from services.event_simulator.engine import generate
from services.event_simulator.stories import DEFAULT_STORY, STORIES, load_scenario

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------


class SeedConfig(BaseSettings):
    """What to generate. ``uv run seed`` sets them, as SEED_* variables."""

    seed_story: str = DEFAULT_STORY
    # What a link of apps/event-simulator changes in the story.
    seed_settings: str = ""
    seed_users: int = 2_000
    # The length of the story, if unset.
    seed_days: int | None = None
    seed_random_seed: int = 0

    model_config = SettingsConfigDict(
        env_prefix="",
        env_file=str(Path(__file__).parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def days(self) -> int:
        story = load_scenario(self.seed_story, self.seed_settings)
        return self.seed_days or story.days


PROGRESS_INTERVAL = 50_000


# ---------------------------------------------------------------------------
# Abstract base seeder
# ---------------------------------------------------------------------------


class BaseSeeder(ABC):
    """Abstract base seeder — data generation only, no DB dependency."""

    _table_name: str

    def __init__(self, config: SeedConfig | None = None):
        self.config = config or SeedConfig()

    # ------------------------------------------------------------------
    # Abstract interface — implemented per dialect
    # ------------------------------------------------------------------

    @abstractmethod
    def seed(self) -> dict[str, int]:
        """Run the full seed: open DB, generate data, write, close, return stats."""
        ...

    @abstractmethod
    def _create_events_table(self) -> None:
        """Create the events table in the target database."""
        ...

    @abstractmethod
    def _insert_events(self, events: list[tuple]) -> None:
        """Bulk-insert a batch of ``(user_id, event_name, timestamp, props)`` tuples."""
        ...

    def _generate(self) -> Iterator[list[tuple]]:
        """The batches of events that the settings ask for."""
        story = self.config.seed_story
        return generate(
            load_scenario(story, self.config.seed_settings),
            hours=STORIES[story]["hours"],
            users=self.config.seed_users,
            days=self.config.days,
            seed=self.config.seed_random_seed,
        )

    def _drop_own_table(self, execute: Callable[[str], Any]) -> None:
        """Make room for a new seed, without ever dropping a user's table.

        A foreign table is left in place: the CREATE TABLE that follows then
        fails with the database's own "already exists" error.
        """
        if self._table_name.startswith(OWNED_PREFIX):
            execute(f"DROP TABLE IF EXISTS {self._table_name}")

    def _run_engine_loop(self) -> dict[str, int]:
        """Insert every batch, print the progress, return what was written."""
        events = 0
        users: set[str] = set()
        printed = 0
        start = time.monotonic()

        for batch in self._generate():
            self._insert_events(batch)
            events += len(batch)
            users.update(event[0] for event in batch)
            if events - printed >= PROGRESS_INTERVAL:
                seconds = time.monotonic() - start
                print(
                    f"  {events:>10,} events ({len(users):,} users, {seconds:.0f}s)",
                    flush=True,
                )
                printed = events

        return {"total_events": events, "total_users": len(users)}

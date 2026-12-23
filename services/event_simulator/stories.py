"""The stories of ``stories.json``, that apps/event-simulator tells too."""

from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import parse_qsl

from services.event_simulator.scenario import Scenario

STORIES: dict[str, dict] = {
    story["id"]: story
    for story in json.loads(
        Path(__file__).with_name("stories.json").read_text(encoding="utf-8")
    )
}
DEFAULT_STORY = "online_store"


def load_scenario(story: str | None = None, link: str | None = None) -> Scenario:
    """A story, and what a link of a page changes in it."""
    changes = _read(link or "")
    named = changes.pop("story", None)
    # How many people the page shows: here, --users says it.
    changes.pop("people", None)
    settings = _read(STORIES[story or named or DEFAULT_STORY]["settings"])
    return Scenario.model_validate(settings | changes)


def _read(link: str) -> dict[str, str]:
    """The settings of a link, alone or at the end of an address."""
    return dict(parse_qsl(link.rpartition("?")[2], keep_blank_values=True))

"""The words of a question that can change, and those of its answer."""

from dataclasses import dataclass
from math import ceil
from typing import Literal


@dataclass(frozen=True)
class Event:
    """Something that people do."""

    kind: Literal["event"] = "event"
    # What the question says when it can be anything. Without it, one has to be chosen.
    any: str | None = None
    # The page then starts with this step of the funnel.
    step: Literal["first", "last"] = "last"


@dataclass(frozen=True)
class Property:
    """What tells people apart: their country, their source..."""

    kind: Literal["property"] = "property"
    # The page starts with the first one of these categories, from the best to the worst,
    # or else with the name of the event.
    categories: tuple[str, ...] = ()


@dataclass(frozen=True)
class Unit:
    """Day, week, month... The period is then made of whole ones."""

    kind: Literal["unit"] = "unit"


@dataclass(frozen=True)
class Choice:
    """One of a few that are always the same, as the days of the week."""

    options: tuple[str, ...]
    # What the question says when it is none of them: "any day".
    any: str
    kind: Literal["choice"] = "choice"


Word = Event | Property | Unit | Choice


LONGEST = 80  # characters of an address in a sentence


def _is_page(event: str | None) -> bool:
    """Many tools name the event of a page by its address."""
    return event is not None and "/" in event and len(event.split()) == 1


def named(event: str | None) -> str:
    """An event in a sentence, as the interface says it: ``/demo``, ``“sign up”``."""
    name = event or ""
    short = f"{name[:LONGEST]}…" if len(name) > LONGEST else name
    return short if _is_page(event) else f"“{short}”"


# Why nobody would be seen from one month to the next.
NEW_IDENTITY = "Some tools, like Umami, give everybody a new identity each month."
SEEN = {"did": "saw", "do": "see", "does": "sees"}


def verb(event: str | None, said: str) -> str:
    """People see a page, and do anything else."""
    return SEEN[said] if _is_page(event) else said


def did(event: str | None) -> str:
    """``saw /demo``, ``did “sign up”``."""
    return f"{verb(event, 'did')} {named(event)}"


def do(event: str | None) -> str:
    """``see /demo``, ``do “sign up”``."""
    return f"{verb(event, 'do')} {named(event)}"


def counted(count: int, one: str, many: str = "") -> str:
    """``1 day``, ``2,521 days``."""
    return f"{count:,} {one if count == 1 else many or f'{one}s'}"


def people(count: int) -> str:
    return counted(count, "person", "people")


def percent(part: float, whole: float) -> str:
    """A share. It is 100% only when nothing is missing, and 0% when there is nothing."""
    value = 100 * part / whole if whole else 0
    if 0 < value < 0.5:
        return "under 1%"
    if 99.5 <= value < 100:
        return "over 99%"
    return f"{value:.0f}%"


def duration(seconds: float) -> str:
    """``40 seconds``, ``3 days``: never less than the time it takes."""
    for unit, length in (("day", 86_400), ("hour", 3_600), ("minute", 60)):
        if seconds > 2 * length or (seconds % length == 0 and seconds >= length):
            return counted(ceil(seconds / length), unit)
    return counted(ceil(seconds), "second")

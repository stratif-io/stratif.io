"""What can be sewn: each stitch keeps the people for whom it is true."""

from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError


class Stitch(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    # Keeps the others: those for whom it is false.
    no: bool = Field(False, alias="not")


class Did(Stitch):
    """They did it, after the events that the thread already has."""

    did: str


class Is(Stitch):
    """One of their events has this value. None: no event has any."""

    property: str = Field(alias="is")
    value: str | None
    # Only this event counts: those who did it, with this value.
    event: str | None = None


class Came(Stitch):
    """They came in these days, both included. From there, only these days count."""

    start: str = Field(alias="from")
    end: str = Field(alias="to")


class Stopped(Stitch):
    """They did nothing else after the last event of the thread."""

    stopped: Literal[True]


class Returned(Stitch):
    """They came on more than one day."""

    returned: Literal[True]


class Once(Stitch):
    """They have a single event."""

    once: Literal[True]


Stitches = list[Did | Is | Came | Stopped | Returned | Once]


class Thread(BaseModel):
    """Whom a thread starts with, and its stitches."""

    model_config = ConfigDict(extra="forbid")

    start: str | None = Field(None, alias="from")
    end: str | None = Field(None, alias="to")
    filters: dict[str, str] = {}
    thread: Stitches = []


def read_stitches(text: str | None) -> Stitches:
    """The stitches written in an address. What is not one is a 400."""
    return _read(TypeAdapter(Stitches), text or "[]")


def read_threads(text: str) -> list[Thread]:
    """Whole threads written in an address."""
    return _read(TypeAdapter(list[Thread]), text)


def _read[T](kind: TypeAdapter[T], text: str) -> T:
    try:
        return kind.validate_json(text)
    except ValidationError as error:
        raise HTTPException(400, "This is not a thread: see /api/reference") from error

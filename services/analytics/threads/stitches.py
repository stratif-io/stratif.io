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


THREAD = TypeAdapter(list[Did | Is | Came | Stopped | Returned | Once])


def read_thread(text: str | None) -> list[Stitch]:
    """The stitches written in an address. What is not one is a 400."""
    try:
        return THREAD.validate_json(text or "[]")
    except ValidationError as error:
        raise HTTPException(400, "This is not a thread: see /api/reference") from error

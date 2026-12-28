"""What can be sewn: each stitch keeps the people for whom it is true."""

from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    ValidationError,
    model_validator,
)


class Stitch(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    # Keeps the others: those for whom it is false.
    no: bool = Field(False, alias="not")


class Did(Stitch):
    """They did it, after the events that the thread already has."""

    did: str
    # And before the first time that they did this one from there, if they ever did.
    before: str | None = None


class Is(Stitch):
    """One of their events has this value. None: no event has any."""

    property: str = Field(alias="is")
    value: str | None
    # Only this event counts: those who did it, with this value.
    event: str | None = None
    # Only the last step of the thread counts, and that time: not the next ones.
    step: bool = False

    @model_validator(mode="after")
    def _is_about_one_of_them(self) -> "Is":
        if self.event and self.step:
            raise ValueError("The last step is one event: it has its name already")
        return self


class Came(Stitch):
    """They came in these days, both included. From there, only these days count.

    With ``not``, they did not come in these days, wherever they are in the page.
    """

    start: str = Field(alias="from")
    end: str = Field(alias="to")
    # Not in these days: they came, but they did not do it.
    event: str | None = None

    @model_validator(mode="after")
    def _is_about_the_others(self) -> "Came":
        if self.event and not self.no:
            raise ValueError(
                "An event in some days is two stitches: the days, the event"
            )
        return self


class Stopped(Stitch):
    """They did nothing else after the last event of the thread."""

    stopped: Literal[True]


class Returned(Stitch):
    """They came on more than one day."""

    returned: Literal[True]


class Often(Stitch):
    """They came on this many days or more."""

    days: int = Field(ge=1)
    # They did it on this many days or more.
    event: str | None = None


class Once(Stitch):
    """They have a single event."""

    once: Literal[True]


class Behind(Stitch):
    """They are behind a number of an analysis: a count of one of its rows."""

    analysis: str
    # The name of the column that counts them, and the first cell of the row.
    count: str
    row: str | None
    # The question: its words, its unit, and the conditions that only it has.
    words: dict[str, str] = {}
    unit: Literal["day", "week", "month", "quarter", "year"] = "day"
    filters: dict[str, str] = {}


def _have_their_step(stitches: list[Stitch]) -> list[Stitch]:
    has_step = False
    for one in stitches:
        if isinstance(one, Did | Came) and not one.no:
            has_step = isinstance(one, Did)
        if isinstance(one, Is) and one.step and not has_step:
            raise ValueError("The value of a step comes after this step")
    return stitches


Stitches = Annotated[
    list[Did | Is | Came | Stopped | Returned | Often | Once | Behind],
    AfterValidator(_have_their_step),
]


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

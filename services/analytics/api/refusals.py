"""When there is no answer, one sentence says why, always at the same place: `detail`."""

from typing import Any, TypedDict

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from slowapi.errors import RateLimitExceeded

from services.analytics.api.described import described
from services.analytics.backends.base import TooMuchToRead


@described
class Refusal(TypedDict):
    detail: str
    """Why there is no answer, in one sentence."""


REFUSALS: dict[int | str, dict[str, Any]] = {
    "4XX": {"model": Refusal, "description": "There is no answer"}
}


def refuse(app: FastAPI) -> None:
    """What is not refused by an `HTTPException`, which has a `detail` already."""
    app.exception_handler(RequestValidationError)(_wrong_words)
    app.exception_handler(TooMuchToRead)(_too_much_to_read)
    app.exception_handler(RateLimitExceeded)(_too_often)


def _wrong_words(_: Request, wrong: RequestValidationError) -> Response:
    """`limit: Input should be less than or equal to 200`."""
    said = []
    for one in wrong.errors():
        _place, *name = one["loc"]
        # In a text that is no JSON, it is not the name of a word.
        is_named = one["type"] != "json_invalid" and name
        word = f"{'.'.join(map(str, name))}: " if is_named else ""
        said.append(f"{word}{one['msg']}")
    return JSONResponse({"detail": "; ".join(said)}, 400)


def _too_much_to_read(_: Request, stopped: TooMuchToRead) -> Response:
    return JSONResponse({"detail": str(stopped)}, 400)


def _too_often(request: Request, reached: RateLimitExceeded) -> Response:
    """With the headers that say when to come back."""
    answer = JSONResponse({"detail": f"Too often: {reached.detail} at most"}, 429)
    return request.app.state.limiter._inject_headers(
        answer, request.state.view_rate_limit
    )

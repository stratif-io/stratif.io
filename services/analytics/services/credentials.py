"""What opens a warehouse, and what to say when a part of it is missing."""

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError

from services.analytics.backends.base import DatabaseBackend


def read_credentials(backend: DatabaseBackend, typed: dict) -> BaseModel:
    """The credentials that this engine needs. A 400 says what is missing or wrong."""
    try:
        return backend.parse_credentials(typed)
    except ValidationError as error:
        # Its own message would repeat what was typed.
        raise HTTPException(400, _said(error)) from None


def _said(error: ValidationError) -> str:
    problems = error.errors(include_input=False, include_url=False)
    names = [str(one["loc"][-1]) for one in problems if one["type"] == "missing"]
    if names:
        return f"The credentials are incomplete: {', '.join(names)}"
    [problem, *_] = problems
    if problem["type"] == "value_error":  # one of ours: a token or a password, for one
        words = problem["msg"].removeprefix("Value error, ")
        return f"The credentials are incomplete: {words}"
    return f"The credentials are not right: {problem['loc'][-1]}: {problem['msg']}"

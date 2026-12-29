"""How a route says what it answers: the reference of the API is made from its types."""

from collections.abc import Callable
from typing import Annotated, Any, TypedDict, get_type_hints, is_typeddict

from fastapi import APIRouter
from pydantic import ConfigDict, Field, with_config

# A TypedDict whose fields say what they are, each one in the line under it.
described = with_config(ConfigDict(use_attribute_docstrings=True))


class DescribedRouter(APIRouter):
    """A TypedDict says what a route answers, and never refuses it.

    FastAPI would: an id that is a number, where the type has a text, would be an error.
    The tests compare each answer with its type. A pydantic model still chooses what is
    sent: a password is not.
    """

    def add_api_route(
        self,
        path: str,
        endpoint: Callable[..., Any],
        *,
        response_model: Any = None,
        responses: dict[int | str, dict[str, Any]] | None = None,
        **route: Any,
    ) -> None:
        answer = response_model or get_type_hints(endpoint).get("return")
        if is_typeddict(answer):
            response_model = Any
            responses = {**(responses or {}), 200: {"model": answer}}
        super().add_api_route(
            path, endpoint, response_model=response_model, responses=responses, **route
        )


# As the database has it. In many of them, the people have a number.
Id = str | int

Sql = Annotated[
    str,
    Field(description="The query behind it, with its values. `people` is not in it."),
]
Queries = Annotated[
    list[str],
    Field(description="The queries behind it, with their values."),
]
Days = TypedDict(
    "Days",
    {
        "from": Annotated[str, Field(description="The first day, `2026-12-01`.")],
        "to": Annotated[str, Field(description="The last day, which is in it.")],
    },
)

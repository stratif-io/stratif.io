"""How a route says what it answers: the reference of the API is made from its types."""

from typing import Annotated, TypedDict

from pydantic import ConfigDict, Field, with_config

# A TypedDict whose fields say what they are, each one in the line under it.
described = with_config(ConfigDict(use_attribute_docstrings=True))

Sql = Annotated[str, Field(description="The query behind it, with its values.")]
Queries = Annotated[
    list[str],
    Field(description="The queries behind it. The last one gave the numbers."),
]
Days = TypedDict(
    "Days",
    {
        "from": Annotated[str, Field(description="The first day, `2026-12-01`.")],
        "to": Annotated[str, Field(description="The last day, which is in it.")],
    },
)

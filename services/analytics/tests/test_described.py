"""A type says what a route answers. It does not stop what a database has."""

import math
from decimal import Decimal
from typing import Any, TypedDict

from fastapi import FastAPI
from fastapi.testclient import TestClient

from services.analytics.api.described import DescribedRouter, described


@described
class Somebody(TypedDict):
    id: str
    """Their id."""
    spent: float
    """What they spent."""
    share: float
    """Their part of it."""


def _app(found: Any = None) -> FastAPI:
    router = DescribedRouter()

    @router.get("/somebody")
    def get_somebody() -> Somebody:
        return found

    app = FastAPI()
    app.include_router(router)
    return app


def test_it_never_refuses_an_answer():
    """An id is often a number, and a number is sometimes not one."""
    found = {"id": 3, "spent": Decimal("2.50"), "share": math.nan}
    answer = TestClient(_app(found)).get("/somebody")
    assert answer.json() == {"id": 3, "spent": "2.50", "share": None}


def test_the_reference_has_its_fields():
    reference = _app().openapi()
    answer = reference["paths"]["/somebody"]["get"]["responses"]["200"]
    schema = answer["content"]["application/json"]["schema"]
    assert schema["$ref"] == "#/components/schemas/Somebody"
    fields = reference["components"]["schemas"]["Somebody"]["properties"]
    assert fields["id"]["description"] == "Their id."

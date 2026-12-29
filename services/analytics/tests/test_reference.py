"""What the server says of its own addresses: the API page is made from it."""

import json
import os
import re
import subprocess
import sys
from typing import get_args

import pytest
from fastapi.testclient import TestClient

from services.analytics.api.connections.models import DbType
from services.analytics.backends import get_backend
from services.analytics.main import app

REFERENCE = app.openapi()
ADDRESSES = [
    pytest.param(route, id=f"{method.upper()} {path}")
    for path, methods in REFERENCE["paths"].items()
    for method, route in methods.items()
]


def seen(schema: dict) -> dict:
    """A schema, and the one that it names."""
    name = schema.get("$ref", "").rpartition("/")[2]
    return REFERENCE["components"]["schemas"][name] if name else schema


def parameters(path: str) -> dict[str, dict]:
    route = REFERENCE["paths"][path]["get"]
    return {one["name"]: one for one in route["parameters"]}


@pytest.mark.parametrize("route", ADDRESSES)
def test_each_one_says_what_it_does_and_what_it_takes(route):
    assert route["description"].strip()
    assert route["tags"][0] in [section["name"] for section in REFERENCE["tags"]]
    silent = [
        one["name"] for one in route.get("parameters", []) if "description" not in one
    ]
    assert silent == []


@pytest.mark.parametrize("route", ADDRESSES)
def test_each_one_says_what_comes_back(route):
    [answer] = [one for status, one in route["responses"].items() if status < "300"]
    if "content" not in answer:
        return  # it says that it has nothing to say: 204
    schema = seen(answer["content"]["application/json"]["schema"])
    assert (
        schema.get("properties")
        or schema.get("items")
        or schema.get("anyOf")
        or (isinstance(schema.get("additionalProperties"), dict))
    ), "it only says that it is an object"


def test_each_field_says_what_it_is():
    silent = [
        f"{name}.{field}"
        for name, schema in REFERENCE["components"]["schemas"].items()
        for field, one in schema.get("properties", {}).items()
        if "description" not in one
    ]
    assert silent == []


def test_a_client_made_from_it_has_names_that_can_be_read():
    """Two types of the same name get the one of their module: services__analytics__…"""
    assert [name for name in REFERENCE["components"]["schemas"] if "__" in name] == []


def test_an_analysis_has_its_own_address_and_its_own_words():
    route = REFERENCE["paths"]["/api/analyses/sources"]["get"]
    assert (route["summary"], route["tags"]) == ("Sources", ["Audience"])
    assert route["description"].startswith(
        "Where do new people come from, by `by`, and how many then do `event`?"
    )
    words = parameters("/api/analyses/sources")
    assert words["by"]["required"] is True
    assert words["by"]["schema"] == {"type": "string", "format": "property"}
    assert words["event"]["schema"] == {"type": "string", "format": "event"}
    assert "unit" not in words
    assert parameters("/api/analyses/lifecycle")["unit"]["schema"] == {
        "type": "string",
        "enum": ["day", "week", "month", "quarter", "year"],
        "default": "day",
    }


@pytest.mark.parametrize("db_type", get_args(DbType))
def test_what_it_says_of_a_database_is_enough_to_open_it(db_type):
    said = REFERENCE["paths"]["/api/connections/"]["post"]["description"]
    engines = [line.split(":", 1) for line in said.split("\n- ")[1:]]
    [needs] = [needs for names, needs in engines if f"`{db_type}`" in names]
    given = dict.fromkeys(re.findall(r"`(\w+)`", needs), "1")
    opened = get_backend(db_type).parse_credentials(given)
    assert opened.model_dump(by_alias=True, exclude_unset=True).keys() == given.keys()


def test_the_former_address_leads_to_the_page():
    answer = TestClient(app).get("/api/reference", follow_redirects=False)
    assert (answer.status_code, answer.headers["location"]) == (307, "/reference")


@pytest.mark.parametrize(("asked", "schemes"), [("false", []), ("true", ["X-API-Key"])])
def test_it_speaks_of_a_key_when_the_server_asks_for_one(asked, schemes):
    code = (
        "import json; from services.analytics.main import app;"
        "print(json.dumps(app.openapi()['components'].get('securitySchemes', {})))"
    )
    env = os.environ | {"STRATIFIO_AUTH_ENABLED": asked, "STRATIFIO_API_KEY": "secret"}
    done = subprocess.run(
        [sys.executable, "-c", code], env=env, capture_output=True, text=True
    )
    said = json.loads(done.stdout.splitlines()[-1])
    assert [one["name"] for one in said.values()] == schemes

"""The columns that say who people are, as an e-mail: filters, that no page shows."""

import json
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

TABLE = """
    CREATE TABLE visits (person VARCHAR, seen_at TIMESTAMP, action VARCHAR,
        mail VARCHAR, town VARCHAR) {end};
    INSERT INTO visits VALUES
        ('a1', '2026-01-05 09:00:00', 'visit', 'ann@example.com', 'Lyon'),
        ('b2', '2026-01-06 09:00:00', 'visit', 'bob@example.com', 'Nice'),
        ('b2', '2026-01-06 09:05:00', 'buy', 'bob@example.com', 'Nice')
"""


@pytest.fixture(scope="module")
def connection(api: TestClient, filled, engine: str) -> str:
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    return filled(engine, TABLE.format(end=end))


@pytest.fixture
def map_email(
    api: TestClient, connection: str, stored: Callable[[str], str]
) -> Callable[[str, bool], None]:
    """Says which column has the e-mail, and whether it is a filter."""

    def map_email(column: str, is_filter: bool) -> None:
        schema = {
            "events_table": stored("visits"),
            "user_id_field": stored("person"),
            "timestamp_field": stored("seen_at"),
            "event_name_field": stored("action"),
            "email_field": stored(column),
            "custom_properties": [
                {"name": "town", "path": stored("town"), "type": "string"}
            ],
        }
        fields = [{"ref": "$email_field", "label": "E-mail"}] if is_filter else []
        for part, body in (("schema", schema), ("filters", {"filter_fields": fields})):
            saved = api.put(f"/api/connections/{connection}/{part}", json=body)
            assert saved.status_code == 200, saved.text

    return map_email


@pytest.fixture
def stored(engine: str) -> Callable[[str], str]:
    """Snowflake turns the names of a table into capitals."""
    return str.upper if engine == "snowflake" else str


BOUGHT = {"event_name": "buy", "properties": {"town": "Nice"}}
CAME = {"event_name": "visit", "properties": {"town": "Nice"}}


def said(answer: dict) -> list[dict]:
    kept = ("event_name", "properties")
    return [{name: event[name] for name in kept} for event in answer["data"]]


@pytest.mark.parametrize("is_filter", [True, False])
def test_people_and_their_events_have_a_page(ask, map_email, is_filter):
    """It does not show who they are."""
    map_email("mail", is_filter)
    assert said(ask("users/b2/events")) == [BOUGHT, CAME]
    assert said(ask("raw/events", user_id="b2")) == [BOUGHT, CAME]
    assert [row["user_id"] for row in ask("users")["data"]] == ["b2", "a1"]


@pytest.mark.parametrize(
    ("column", "bob"), [("mail", "bob@example.com"), ("person", "b2")]
)
def test_an_email_is_a_filter(ask, api, connection, map_email, column, bob):
    """Even when it is what tells people apart."""
    map_email(column, True)
    options = api.get(f"/api/connections/{connection}/filter-options").json()
    assert bob in options["$email_field"]
    answer = ask("raw/events", filters=json.dumps({"$email_field": bob}))
    assert said(answer) == [BOUGHT, CAME]


def test_the_filter_on_the_email_has_its_values(ask, map_email):
    """A page asks for them as it does for those of a country."""
    map_email("mail", True)
    answer = ask(
        "pivot",
        row_dimensions="$email_field",
        measures="count_events,unique_users",
        limit=200,
    )
    assert answer["data"] == [
        {"$email_field": "bob@example.com", "count_events": 2, "unique_users": 1},
        {"$email_field": "ann@example.com", "count_events": 1, "unique_users": 1},
    ]

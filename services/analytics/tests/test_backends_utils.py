"""Tests for backend/_utils.py shared helpers."""

import pytest

from services.analytics.backends._utils import (
    json_properties,
    pick_events_table,
    sample_property_types,
    validate_identifier,
)


@pytest.mark.parametrize(
    "name", [None, "events", "my-project.sales.events", "events_*"]
)
def test_the_name_of_a_table_can_go_in_a_query(name):
    """``events_*`` is what BigQuery calls a table for each day."""
    validate_identifier(name)


@pytest.mark.parametrize("name", ["", "a b", 'a"b', "a`b", "a;b", "*", "a*b", "a*.b"])
def test_what_could_leave_its_quotes_cannot(name):
    with pytest.raises(ValueError, match="Invalid identifier"):
        validate_identifier(name)


def test_pick_events_table_honors_bare_hint():
    assert pick_events_table(["evenement", "events"], "evenement") == "evenement"


def test_pick_events_table_honors_schema_qualified_hint():
    # Frontend sends "main.evenement" but backend lists bare names.
    # The hint's last dotted segment must still be honored.
    assert pick_events_table(["evenement", "events"], "main.evenement") == "evenement"


def test_pick_events_table_ignores_the_case_of_a_hint():
    assert pick_events_table(["EVENEMENT", "EVENTS"], "evenement") == "EVENEMENT"


def test_pick_events_table_qualified_hint_not_found_falls_back():
    # Hint last-segment not in tables → fall back to known name.
    assert pick_events_table(["evenement", "events"], "main.other") == "events"


def test_pick_events_table_no_hint_picks_known_name():
    assert pick_events_table(["evenement", "events"], None) == "events"


def test_pick_events_table_no_hint_no_known_picks_first():
    assert pick_events_table(["foo", "bar"], None) == "foo"


def test_pick_events_table_empty():
    assert pick_events_table([], None) is None
    assert pick_events_table([], "main.evenement") is None


def to_number(expr: str) -> str:
    return f"TRY_CAST({expr} AS DOUBLE)"


def test_sample_reads_the_first_rows():
    """PostgreSQL refuses a subquery without a name before version 16."""
    asked = []
    sample_property_types(
        asked.append, "events", {"price": "e1", "qty": "e2"}, to_number
    )
    assert asked == [
        "SELECT MAX(TRY_CAST(e1 AS DOUBLE)) AS col_0, MAX(TRY_CAST(e2 AS DOUBLE)) AS col_1 "
        'FROM (SELECT * FROM "events" LIMIT 500) AS first_rows'
    ]


def test_sample_detects_numeric_property():
    """Non-null MAX result → property upgraded to 'number'."""

    def execute_fn(sql):
        return [(3.14,)]

    result = sample_property_types(
        execute_fn,
        "events",
        {"total_amount": "json_extract(properties, '$.total_amount')"},
        to_number,
    )
    assert result == {"total_amount": "number"}


def test_sample_non_numeric_not_upgraded():
    """NULL MAX result → property not in result dict."""

    def execute_fn(sql):
        return [(None,)]

    result = sample_property_types(
        execute_fn,
        "events",
        {"label": "json_extract(properties, '$.label')"},
        to_number,
    )
    assert result == {}


def test_sample_mixed_properties():
    """Multiple props: only non-null ones upgraded."""

    def execute_fn(sql):
        return [(5.0, None, 42.0)]

    result = sample_property_types(
        execute_fn,
        "events",
        {"price": "e1", "name": "e2", "qty": "e3"},
        to_number,
    )
    assert result == {"price": "number", "qty": "number"}
    assert "name" not in result


def test_sample_returns_empty_on_db_exception():
    """Any DB error → empty dict (silent fallback)."""

    def execute_fn(sql):
        raise RuntimeError("db error")

    result = sample_property_types(execute_fn, "events", {"x": "expr"}, to_number)
    assert result == {}


def test_sample_returns_empty_for_empty_props():
    """No properties → empty dict, no query issued."""
    called = []

    def execute_fn(sql):
        called.append(sql)
        return []

    result = sample_property_types(execute_fn, "events", {}, to_number)
    assert result == {}
    assert called == []


def test_sample_returns_empty_when_no_rows():
    """Empty result set → empty dict."""
    result = sample_property_types(lambda sql: [], "events", {"x": "e"}, to_number)
    assert result == {}


def test_the_keys_of_a_json_are_properties():
    values = ['{"plan": "pro", "seats": 3}', None, "", '{"seats": 2.5, "vip": true}']
    assert json_properties("props", values) == [
        {"name": "plan", "path": "props.plan", "type": "string"},
        {"name": "seats", "path": "props.seats", "type": "number"},
        {"name": "vip", "path": "props.vip", "type": "string"},
    ]


def test_an_object_inside_a_json_gives_its_own_keys():
    values = ['{"page": {"url": "/", "size": {"w": 1}}}', '{"page": null}']
    assert [prop["path"] for prop in json_properties("props", values)] == [
        "props.page.size",
        "props.page.url",
    ]


def test_a_key_that_is_not_always_a_number_is_a_text():
    [price] = json_properties("props", ['{"price": 10}', '{"price": "free"}'])
    assert price["type"] == "string"


def test_a_text_is_not_a_json():
    assert json_properties("name", ["Ann", "12", "[1]", "{not json", '"a"']) == []

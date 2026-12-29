"""What a question may contain, on every engine.

An event and the value of a property are any text. A property is one of those of the
connection, and a unit of time one of a list: anything else is refused.
"""

import json
from collections.abc import Callable

import pytest

ANY_TEXT = pytest.mark.parametrize(
    "text", ["it's", 'the "best"', "C:\\", "100%", "ready?"]
)


@pytest.fixture
def get(api, connection) -> Callable:
    def get(page: str, **params: str):
        return api.get(f"/api/{page}", params={"connection_id": connection, **params})

    return get


@ANY_TEXT
@pytest.mark.parametrize("end", ["start_event", "end_event"])
def test_an_event_has_any_name(get, end, text):
    response = get("path-analysis", **{end: text}, filters='{"country": "US"}')
    assert (response.status_code, response.json().get("data")) == (200, [])


@ANY_TEXT
def test_the_value_of_a_property_is_any_text(get, text):
    kept = {"event_filter": text, "filters": json.dumps({"country": text})}
    response = get("pivot", row_dimensions="city", measures="count_events", **kept)
    assert (response.status_code, response.json().get("data")) == (200, [])


def test_paths_keep_the_events_with_these_properties(get):
    kept = {
        "page_view": {"country": "US"},
        "signup": {"device_type": ["Desktop", "Mobile"]},
        "add_to_cart": {"device_type_like": "%le%"},
    }
    response = get(
        "path-analysis",
        start_event="page_view",
        end_event="add_to_cart",
        filters='{"city": "New York|Paris"}',
        event_filters=json.dumps(kept),
    )
    # Only user_004 keeps the three events, on each of 72 visits.
    paths = {path["path"]: path for path in response.json()["data"]}
    path = paths["page_view -> signup -> add_to_cart"]
    assert (path["occurrence_count"], path["unique_users"]) == (72, 1)


@pytest.mark.parametrize(
    "properties", [{"nowhere": "FR"}, {"nowhere_gt": 1}, {"country_gt": "many"}]
)
def test_paths_refuse_other_properties_and_numbers(get, properties):
    kept = json.dumps({"page_view": properties})
    assert get("path-analysis", event_filters=kept).status_code == 400


def test_a_pivot_groups_and_filters_by_the_properties(get):
    response = get(
        "pivot",
        row_dimensions="country",
        measures="count_events,count_distinct:city",
        event_filter="signup",
        filters='{"country": "FR|UK", "device_type": "Mobile"}',
    )
    assert response.json()["data"] == [
        {"country": "FR", "count_events": 144, "count_distinct_city": 1},
        {"country": "UK", "count_events": 72, "count_distinct_city": 1},
    ]


@pytest.mark.parametrize(
    "question",
    [
        {"row_dimensions": "nowhere"},
        {"column_dimensions": "nowhere"},
        {"measures": "max:nowhere"},
        {"measures": "median:city"},
    ],
    ids=["row", "column", "property", "aggregate"],
)
def test_a_pivot_refuses_other_words(get, question):
    answer = get("pivot", **{"measures": "count_events", **question})
    assert answer.status_code == 400
    assert answer.json()["detail"].startswith("Unknown ")


def test_a_trend_refuses_an_unknown_unit(get):
    question = {"metric": "total_events", "granularity": "fortnight"}
    assert get("mission-control/trend", **question).status_code == 400

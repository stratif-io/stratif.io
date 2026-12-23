"""What a question may contain, on every engine.

An event and the value of a property are any text. A property is one of those of the
connection, and a unit of time one of a list: anything else is refused.
"""

import json
from collections.abc import Callable

import pytest

COUNTRY = {"field": "country"}
IS_FRANCE = {"type": "equals", "filter": "FR"}
IS_KINGDOM = {"type": "equals", "filter": "UK"}


@pytest.fixture
def get(api, connection) -> Callable:
    def get(page: str, **params: str):
        return api.get(f"/api/{page}", params={"connection_id": connection, **params})

    return get


@pytest.fixture
def rows(api, connection) -> Callable:
    """The rows of the pivot grid."""

    def rows(**question):
        params = {"connection_id": connection}
        return api.post("/api/pivot/grid/rows", params=params, json=question)

    return rows


@pytest.mark.parametrize("name", ["it's", 'the "best"', "C:\\", "100%", "ready?"])
@pytest.mark.parametrize("end", ["start_event", "end_event"])
def test_an_event_has_any_name(get, end, name):
    response = get("path-analysis", **{end: name}, filters='{"country": "US"}')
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


def test_the_grid_groups_and_filters_by_the_properties(rows):
    either = {"operator": "OR", "condition1": IS_FRANCE, "condition2": IS_KINGDOM}
    response = rows(
        rowGroupCols=[COUNTRY],
        valueCols=[{"field": "event_count"}, {"field": "city", "aggFunc": "count"}],
        filterModel={"country": either},
        event_filter="signup",
        extra_filters={"device_type": "Mobile"},
        sortModel=[{"colId": "country"}],
    )
    assert response.json()["rows"] == [
        {"country": "FR", "event_count": 144, "city": 1},
        {"country": "UK", "event_count": 72, "city": 1},
    ]


@pytest.mark.parametrize(
    "question",
    [
        {"rowGroupCols": [{"field": "nowhere"}]},
        {"valueCols": [{"field": "nowhere", "aggFunc": "max"}]},
        {"pivotCols": [{"field": "nowhere"}], "pivotMode": True},
        {"filterModel": {"nowhere": IS_FRANCE}},
        {
            "filterModel": {
                "country": {
                    "operator": "BUT",
                    "condition1": IS_FRANCE,
                    "condition2": IS_KINGDOM,
                }
            }
        },
        {"extra_filters": {"nowhere": "FR"}},
    ],
    ids=["group", "value", "column", "filter", "operator", "extra"],
)
def test_the_grid_refuses_other_words(rows, question):
    assert rows(**question).status_code == 400


def test_the_values_of_an_unknown_property_are_refused(get):
    assert get("pivot/grid/filter-values", field="nowhere").status_code == 400


def test_a_trend_refuses_an_unknown_unit(get):
    question = {"metric": "total_events", "granularity": "fortnight"}
    assert get("mission-control/trend", **question).status_code == 400

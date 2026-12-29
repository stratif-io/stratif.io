"""An event can lack a property, and a property can be a number, on every engine.

What is not a number counts as absent.
"""

import json
from collections.abc import Callable, Iterator

import pytest
from fastapi.testclient import TestClient

from services.analytics.tests.engines.dataset import EventRow

PRICES = {
    "FR": [10, 2.5, "20.5"],
    "UK": ["free", "", "12abc", "NaN", "Infinity", "1e999", None, [1, 2]],
    "US": [-4, 1e3],
}
EVENTS = [
    EventRow(
        user_id=f"user_{country}",
        timestamp="2024-01-01 10:00:00",
        event_name="order",
        properties=json.dumps({"country": country, "price": price}),
    )
    for country, prices in PRICES.items()
    for price in prices
] + [
    EventRow(
        user_id="user_FR",
        timestamp="2024-01-01 11:00:00",
        event_name="visit",
        properties='{"country": "FR", "page": {"url": "/home"}, "order": "first"}',
    ),
    EventRow(
        user_id="user_from_nowhere",
        timestamp="2024-01-01 00:30:00",
        event_name="visit",
        properties="{}",
    ),
]


@pytest.fixture(scope="module")
def connection(connected) -> Iterator[str]:
    with connected("test_orders", EVENTS) as connection:
        yield connection


@pytest.fixture
def declare(api: TestClient, connection: str) -> Iterator[Callable[..., None]]:
    """Says what a property is, as in the setup screen: a "number", or a "string"."""
    url = f"/api/connections/{connection}/schema"
    before = api.get(url).json()
    # Snowflake keeps the name of the column in capitals.
    column = before["custom_properties"][0]["path"].partition(".")[0]

    def declare(name: str, kind: str, field: str = "") -> None:
        others = [p for p in before["custom_properties"] if p["name"] != name]
        prop = {"name": name, "path": f"{column}.{field or name}", "type": kind}
        schema = {**before, "custom_properties": [*others, prop]}
        assert api.put(url, json=schema).status_code == 200

    yield declare
    assert api.put(url, json=before).status_code == 200


@pytest.fixture
def filter_by(api: TestClient, connection: str) -> Iterator[Callable[..., None]]:
    """Says which fields are filters, as in the setup screen."""
    url = f"/api/connections/{connection}/filters"

    def filter_by(*fields: dict) -> None:
        body = {"filter_fields": [{"label": "Any", **field} for field in fields]}
        assert api.put(url, json=body).status_code == 200

    yield filter_by
    filter_by()


ALL = {"sum": 1029, "avg": 205.8, "min": -4, "max": 1000}
FR = {"sum": 33, "avg": 11, "min": 2.5, "max": 20.5}
UK = {"sum": None, "avg": None, "min": None, "max": None}
US = {"sum": 996, "avg": 498, "min": -4, "max": 1000}


def prices(numbers: dict) -> dict:
    return {f"{aggregate}_price": number for aggregate, number in numbers.items()}


def test_the_numbers_of_all_events(ask):
    measures = "sum:price,avg:price,min:price,max:price"
    assert ask("pivot", measures=measures)["data"] == [prices(ALL)]


def test_the_numbers_of_each_group(ask):
    """A group without a number comes last."""
    measures = "sum:price,avg:price,min:price,max:price"
    question = {"row_dimensions": "country", "event_filter": "order"}
    assert ask("pivot", measures=measures, **question)["data"] == [
        {"country": "US", **prices(US)},
        {"country": "FR", **prices(FR)},
        {"country": "UK", **prices(UK)},
    ]


def test_an_event_without_the_property(ask):
    """It is in a group of its own, and it is not one more value."""
    answer = ask("pivot", row_dimensions="country", measures="count_events")
    assert {row["country"]: row["count_events"] for row in answer["data"]} == {
        "UK": 8,
        "FR": 4,
        "US": 2,
        None: 1,
    }
    answer = ask("pivot", measures="count_distinct:country")
    assert answer["data"] == [{"count_distinct_country": 3}]


def test_an_event_does_not_name_the_properties_it_lacks(ask):
    events = ask("raw/events", user_id="user_from_nowhere")["data"]
    assert [event["properties"] for event in events] == [{}]


@pytest.mark.parametrize("name", ["page.url", "order"])
def test_a_property_has_any_name(ask, declare, name):
    """Even inside another one, even a word of SQL."""
    declare(name, "string")
    value = "/home" if name == "page.url" else "first"
    answer = ask(
        "pivot",
        row_dimensions=name,
        measures=f"count_events,count_distinct:{name}",
        filters=json.dumps({name: value}),
    )
    assert answer["data"] == [
        {name: value, "count_events": 1, f"count_distinct_{name}": 1}
    ]


def test_everything_that_a_query_can_read(ask, declare, run):
    """The SQL page writes a name at each click: what it writes has to run."""
    declare("page.url", "string")
    written = {
        it["name"].lower(): it["sql"] for it in ask("query-studio/events")["columns"]
    }
    assert {"user_id", "event_name", "timestamp", "country", "price"} <= set(written)
    everything = ", ".join(written.values())
    assert len(run(f"SELECT {everything} FROM events")) == len(EVENTS)
    pages = (
        f"SELECT {written['page.url']} AS page FROM events WHERE event_name = 'visit'"
    )
    assert sorted(run(pages), key=str) == [["/home"], [None]]


@pytest.mark.parametrize(
    ("column", "counts"),
    [
        ("country", {"-": 1, "FR": 4, "UK": 8, "US": 2}),
        ("hour", {"0": 1, "10": 13, "11": 1}),
    ],
)
def test_a_column_for_each_value(ask, column, counts):
    answer = ask("pivot", column_dimensions=column, measures="count_events")
    assert answer["data"] == [
        {f"{value}_count_events": count for value, count in counts.items()}
    ]


def test_the_events_of_each_hour(ask):
    rows = ask("pivot", row_dimensions="hour_bucket", measures="count_events")["data"]
    assert {
        row["hour_bucket"].replace("T", " ")[:19]: row["count_events"] for row in rows
    } == {"2024-01-01 00:00:00": 1, "2024-01-01 10:00:00": 13, "2024-01-01 11:00:00": 1}


def test_the_numbers_in_columns(ask):
    """Nothing counts for zero, but nothing has no price."""
    answer = ask(
        "pivot",
        row_dimensions="event_name",
        column_dimensions="country",
        measures="sum:price,count_events",
    )
    assert sorted(answer["data"], key=lambda row: row["event_name"]) == [
        {
            "event_name": "order",
            "-_sum:price": None,
            "-_count_events": 0,
            "FR_sum:price": 33,
            "FR_count_events": 3,
            "UK_sum:price": None,
            "UK_count_events": 8,
            "US_sum:price": 996,
            "US_count_events": 2,
        },
        {
            "event_name": "visit",
            "-_sum:price": None,
            "-_count_events": 1,
            "FR_sum:price": None,
            "FR_count_events": 1,
            "UK_sum:price": None,
            "UK_count_events": 0,
            "US_sum:price": None,
            "US_count_events": 0,
        },
    ]


def test_the_numbers_in_columns_only(ask):
    answer = ask("pivot", column_dimensions="country", measures="avg:price")
    assert answer["data"] == [
        {
            "-_avg:price": None,
            "FR_avg:price": 11,
            "UK_avg:price": None,
            "US_avg:price": 498,
        }
    ]


@pytest.mark.parametrize("page", ["raw/events", "users/user_FR/events"])
def test_a_property_that_is_a_filter_is_there_once(
    api, connection, ask, filter_by, page
):
    """A filter has the id of a property, or of a field that every event has.

    An older one has the name or the path of its field.
    """
    before = ask(page)
    schema = api.get(f"/api/connections/{connection}/schema").json()
    properties = schema["custom_properties"]
    ids = [prop["id"] for prop in properties]
    ids += ["$user_id_field", "$event_name_field", "$timestamp_field"]
    fields = [prop["path"] for prop in properties] + ["country", "user_id"]
    filter_by(*({"ref": id} for id in ids), *({"field": field} for field in fields))
    assert ask(page) == before


@pytest.mark.parametrize("kind", ["number", "string"])
def test_the_properties_that_are_numbers(ask, declare, kind, engine):
    """What is in the events counts as much as what was declared.

    But not on BigQuery: such a look at the events is billed for all of them.
    """
    declare("price", kind)
    numbers = ask("pivot/options")["numeric_dimensions"]
    is_known = kind == "number" or engine != "bigquery"
    assert [number["value"] for number in numbers] == ["price"] * is_known


@pytest.mark.parametrize("name", ["app_version", "OS Version", "order_id", "orderId"])
def test_what_nobody_adds_up_is_no_number(ask, declare, name):
    """The average of the versions 5.1 and 5.2 says nothing."""
    declare(name, "string", "price")
    numbers = ask("pivot/options")["numeric_dimensions"]
    assert name not in [number["value"] for number in numbers]


def test_a_rate_of_conversion_is_a_number(ask, declare, engine):
    """It has the word "version" in it. BigQuery only knows what was declared."""
    declare("conversion_rate", "string", "price")
    numbers = ask("pivot/options")["numeric_dimensions"]
    is_found = "conversion_rate" in [number["value"] for number in numbers]
    assert is_found == (engine != "bigquery")


@pytest.mark.parametrize(
    ("price", "orders"),
    [
        ({"price_gte": 2.5}, 3),
        ({"price_gt": 2.5}, 2),
        ({"price_lt": 10}, 1),
        ({"price": 20.5}, 1),
    ],
)
def test_a_path_through_the_orders_of_this_price(ask, price, orders):
    kept = json.dumps({"order": price, "visit": {}})
    paths = ask("path-analysis", event_filters=kept, max_path_length=2)["data"]
    times = {path["path"]: path["occurrence_count"] for path in paths}
    assert times.pop("order -> visit") == 1
    assert sum(times.values()) == orders - 1


@pytest.mark.parametrize(
    "engine",
    [
        # Reading a warehouse has a price: Snowflake and Databricks only read some events.
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("duckdb", "sqlite", "postgresql", "clickhouse")
    ],
    scope="session",
)
def test_a_property_that_a_single_event_has_is_found(engine, api, connected):
    """The last one of thousands: nobody has to add it."""
    events: list[EventRow] = [
        {**EVENTS[0], "timestamp": f"2024-01-02 10:{at // 60:02}:{at % 60:02}"}
        for at in range(3000)
    ]
    events[-1]["properties"] = '{"country": "FR", "gift": {"coupon": "SPRING"}}'
    with connected("test_rare_property", events) as connection:
        found = api.get(f"/api/connections/{connection}/schema").json()
    names = {one["name"] for one in found["custom_properties"]}
    assert names == {"country", "price", "gift.coupon"}

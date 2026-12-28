"""What only BigQuery has: a table for each day, and records inside a row."""

import json
import re
from collections.abc import Callable, Iterator

import pytest
from google.cloud.bigquery import TimePartitioning

from services.analytics.analyses import ANALYSES
from services.analytics.api.mission_control import SUPPORTED_METRICS
from services.analytics.backends.bigquery.connection import Connection
from services.analytics.main import app

pytestmark = pytest.mark.xdist_group("bigquery")

EVENT = "(user_id STRING, timestamp TIMESTAMP, event_name STRING)"
DAYS = f"""
    CREATE TABLE visits_20230101 {EVENT};
    CREATE TABLE visits_20240101 {EVENT};
    CREATE TABLE visits_20240102 {EVENT};
    CREATE TABLE visits_20240103 {EVENT};
    CREATE TABLE visits_20241399 {EVENT};
    INSERT INTO visits_20230101 VALUES ('zoe', '2024-01-02 12:00:00', 'lost');
    INSERT INTO visits_20240101 VALUES ('ann', '2024-01-01 10:00:00', 'visit');
    INSERT INTO visits_20240102 VALUES
        ('ann', '2024-01-01 23:30:00', 'visit'), ('bob', '2024-01-02 10:00:00', 'visit');
    INSERT INTO visits_20240103 VALUES ('ann', '2024-01-03 10:00:00', 'order')
"""
RECORDS = """
    CREATE TABLE orders (
        user_id INT64, timestamp DATETIME, event_name STRING,
        client STRUCT<country STRING, born DATE>,
        seller STRUCT<country STRING, said JSON>,
        tags ARRAY<STRING>, price NUMERIC, is_paid BOOL
    );
    INSERT INTO orders VALUES
        (1, DATETIME '2024-01-01 10:00:00', 'order', STRUCT('FR', DATE '1990-05-01'),
            STRUCT('US', JSON '{"plan": "pro"}'), ['a', 'b'], 12.5, TRUE),
        (2, DATETIME '2024-01-02 10:00:00', 'order', STRUCT('US', DATE '1980-05-01'),
            STRUCT('US', JSON '{"plan": "free"}'), [], 8, FALSE),
        (1, DATETIME '2024-01-03 10:00:00', 'refund', NULL, NULL, NULL, NULL, NULL)
"""

# One date has no time zone, another has one, the last one has no time.
SHOP = """
    CREATE TABLE clients (id INT64, country STRING, created_at DATETIME,
        photo BYTES, home GEOGRAPHY, tags ARRAY<STRING>, said JSON);
    CREATE TABLE orders (id INT64, client_id INT64, created_at TIMESTAMP);
    CREATE TABLE parcels (id INT64, client_id INT64, sent_on DATE);
    CREATE VIEW papers AS SELECT photo, home, tags, said FROM clients;
    INSERT INTO clients VALUES
        (1, 'FR', DATETIME '2024-01-01 10:00:00', b'\\xff', ST_GEOGPOINT(2.3, 48.8),
            ['a'], JSON '{"plan": "pro"}'),
        (2, 'US', DATETIME '2024-01-02 10:00:00', NULL, NULL, [], NULL);
    INSERT INTO orders VALUES (10, 1, '2024-01-03 10:00:00');
    INSERT INTO parcels VALUES (20, 1, DATE '2024-01-04')
"""

# As Segment and RudderStack send them. The last event arrives before it happens.
LOG = """
    CREATE TABLE tracks (id STRING, anonymous_id STRING, user_id STRING,
        timestamp TIMESTAMP, received_at TIMESTAMP, event STRING, event_text STRING);
    CREATE TABLE users (id STRING, received_at TIMESTAMP, role STRING);
    INSERT INTO tracks VALUES
        ('1', 'a', 'ann', '2024-01-10 10:00:00', '2024-01-10 10:00:01', 'buy', 'Buy'),
        ('2', 'a', 'ann', '2024-01-20 10:00:00', '2024-01-25 10:00:00', 'buy', 'Buy'),
        ('3', 'a', 'ann', '2024-01-20 11:00:00', '2024-01-02 10:00:00', 'buy', 'Buy');
    INSERT INTO users VALUES
        ('ann', '2024-01-01 10:00:00', 'admin'), ('bob', '2024-01-01 10:00:00', 'reader'),
        ('cleo', '2024-01-01 10:00:00', 'reader')
"""


@pytest.fixture(scope="module")
def connect(api, filled) -> Callable[[str, str], str]:
    """A connection to these tables, set up on one of them as the screen does it."""

    def connect(script: str, table: str) -> str:
        connection = filled("bigquery", script)
        url = f"/api/connections/{connection}/schema"
        found = api.get(f"{url}/detect", params={"events_table": table}).json()
        properties = found["proposed_custom_properties"]
        setup = {"events_table": found["events_table"], "custom_properties": properties}
        saved = api.put(url, json={**setup, **found["suggestions"]})
        assert saved.status_code == 200, saved.text
        return connection

    return connect


@pytest.fixture(scope="module")
def days(connect) -> str:
    return connect(DAYS, "visits_*")


@pytest.fixture(scope="module")
def orders(connect) -> str:
    return connect(RECORDS, "orders")


@pytest.fixture
def count(api) -> Callable[..., int]:
    """The number of events: ``count(orders, start_date="2024-01-01")``."""

    def count(connection: str, **asked: str) -> int:
        asked |= {"connection_id": connection, "measures": "count_events"}
        answer = api.get("/api/pivot", params=asked)
        assert answer.status_code == 200, answer.text
        return answer.json()["data"][0]["count_events"]

    return count


def test_the_tables_of_the_days_are_one_table(api, days):
    """But the one that is no day of the calendar."""
    tables = api.get(f"/api/connections/{days}/tables").json()["tables"]
    names = {table["name"]: table["full_name"] for table in tables}
    assert list(names) == ["visits_*", "visits_20241399"]
    answer = api.get(
        f"/api/connections/{days}/columns", params={"table": names["visits_*"]}
    )
    assert answer.json()["columns"] == ["user_id", "timestamp", "event_name"]


@pytest.mark.parametrize(
    ("first", "last", "events"),
    [
        # An event of the night is in the table of the next day.
        ("2024-01-01", "2024-01-01", 2),
        ("2024-01-02", "2024-01-03", 2),
        ("2024-01-01", "2024-01-03", 4),
    ],
)
def test_only_the_tables_of_the_period_are_read(count, days, first, last, events):
    """``lost`` is of these days, and in the table of another year."""
    assert count(days, start_date=first, end_date=last) == events
    assert count(days) == 5


# Beside its period, what a page has to be told.
WORDS = {"event": "visit", "property": "event_name", "unit": "week"}
NEEDED = {"measures": "count_events", "events": "visit,order"}
# They need what somebody did before, whenever it was.
READ_EVERYTHING = {
    *("retention", "raw/sessions", "sessions/summary", "story", "loyalty"),
    *("analyses/lifecycle", "analyses/sources"),
    *(f"mission-control/metric {who}" for who in ("new_users", "returning_users")),
    "mission-control/trend new_users",
    *(f"mission-control/{one} resurrected_users" for one in ("metric", "trend")),
}


def _pages_with_a_period() -> Iterator[tuple[str, dict[str, str]]]:
    """As the API describes them: a new page is tried too."""
    for path, ways in app.openapi()["paths"].items():
        page = path.removeprefix("/api/")
        names = {one["name"] for one in ways.get("get", {}).get("parameters", [])}
        if "start_date" not in names:
            continue
        if "metric" in names:
            for metric in sorted(SUPPORTED_METRICS):
                yield f"{page} {metric}", {"metric": metric}
        elif "id" in names:
            for id, analysis in ANALYSES.items():
                asked = {name: one.kind for name, one in analysis.words.items()}
                # A kind that is not here has an answer of its own.
                words = {
                    name: WORDS[one] for name, one in asked.items() if one in WORDS
                }
                yield page.format(id=id), words
        else:
            yield page, {name: NEEDED[name] for name in NEEDED if name in names}


@pytest.mark.parametrize(
    ("page", "asked"),
    [pytest.param(*one, id=one[0]) for one in _pages_with_a_period()],
)
def test_a_page_leaves_out_the_other_days(api, days, monkeypatch, page, asked):
    """The numbers stay right without this. The bill does not."""
    read: list[str] = []
    ask = Connection.ask

    def ask_and_say(self, query, params=None):
        read.extend(
            re.findall(r"FORMAT_DATE\('%Y%m%d', '(.+?)'\)", self._whole(query, params))
        )
        return ask(self, query, params)

    monkeypatch.setattr(Connection, "ask", ask_and_say)
    # What was asked before is not asked again.
    assert api.patch(f"/api/connections/{days}", json={}).status_code == 200
    period = {"start_date": "2024-06-10", "end_date": "2024-06-16"}
    params = {"connection_id": days, **period, **asked}
    answer = api.get(f"/api/{page.split()[0]}", params=params)
    assert answer.status_code == 200, answer.text
    # At most the week before, to compare, and the 30 days before each of its days.
    assert (min(read) < "2024-05-04") == (page in READ_EVERYTHING), read


@pytest.mark.parametrize(
    ("name", "value", "events"),
    [
        ("client.country", "US", 1),
        ("seller.country", "US", 2),
        ("client.born", "1990-05-01", 1),
        ("seller.said", '{"plan":"pro"}', 1),
        ("price", "12.5", 1),
        ("is_paid", "false", 1),
    ],
)
def test_a_property_can_be_in_a_record_and_of_any_type(
    count, orders, name, value, events
):
    period = {"start_date": "2024-01-01", "end_date": "2024-01-03"}
    assert count(orders, filters=json.dumps({name: value}), **period) == events


def test_a_list_is_not_offered_as_a_property(api, orders):
    """It has no value to choose. Somebody can still add it."""
    schema = api.get(f"/api/connections/{orders}/schema").json()
    names = {prop["name"] for prop in schema["custom_properties"]}
    assert names == {
        *("client.country", "client.born", "seller.country", "seller.said"),
        *("price", "is_paid"),
    }


def test_the_days_of_a_date_without_a_time_zone(count, orders):
    """A DATETIME is not a TIMESTAMP: BigQuery does not compare them."""
    assert count(orders, start_date="2024-01-02", end_date="2024-01-02") == 1


def test_the_search_reads_every_kind_of_column(api, filled):
    """And puts three kinds of dates in one list."""
    connection = filled("bigquery", SHOP)
    answer = api.post(f"/api/connections/{connection}/discover", json={})
    assert answer.status_code == 200, answer.text
    found = answer.json()
    assert found["notes"] == []
    assert found["preview"]["actions"] == [
        {"name": "client created", "events": 2, "people": 2},
        {"name": "order created", "events": 1, "people": 1},
        {"name": "parcel sent", "events": 1, "people": 1},
    ]
    assert found["preview"]["first"] == "2024-01-01T10:00:00"
    assert found["preview"]["last"] == "2024-01-04T00:00:00"


def test_a_log_is_read_from_the_first_day_and_the_people_whole(
    api, filled, count, monkeypatch
):
    """The emulator cuts a table by days, and does not say it."""
    get = Connection.get

    def get_with_its_days(self, name):
        table = get(self, name)
        table.time_partitioning = TimePartitioning(field="received_at")
        return table

    monkeypatch.setattr(Connection, "get", get_with_its_days)
    connection = filled("bigquery", LOG)
    url = f"/api/connections/{connection}"
    found = api.post(f"{url}/discover", json={}).json()
    assert (found["tool"], found["preview"]["events"]) == ("Segment or RudderStack", 3)
    assert api.put(f"{url}/schema", json=found["settings"]).status_code == 200
    period = {"start_date": "2024-01-15", "end_date": "2024-01-31"}
    assert count(connection) == 3
    assert count(connection, **period) == 1
    admins = json.dumps({"user_role": "admin"})
    assert count(connection, **period, filters=admins) == 1

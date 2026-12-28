"""What BigQuery is asked, and what we make of its answers.

``Google`` is a small server that says what a test wants it to say. The SQL itself is
tried in ``engines/``, on an emulator.
"""

import json
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import parse_qsl, urlsplit

import pytest
from google.auth.exceptions import DefaultCredentialsError
from pydantic import ValidationError

from services.analytics.backends import get_backend
from services.analytics.backends.base import DatabaseBackend, TooMuchToRead
from services.analytics.backends.bigquery.credentials import BigQueryCredentials
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.tests.api_over import api_over

DATASET = {
    "datasetReference": {"projectId": "shop", "datasetId": "sales"},
    "location": "EU",
}
ONE_ROW = {
    "jobComplete": True,
    "schema": {"fields": [{"name": "n", "type": "INTEGER"}]},
    "rows": [{"f": [{"v": "1"}]}],
    "totalRows": "1",
}


class Google:
    """Keeps what it was asked. ``answers`` has a status and a body for each path."""

    def __init__(self) -> None:
        self.asked: list[tuple[str, str, dict]] = []
        self.answers: dict[str, tuple[int, dict]] = {
            "shop/datasets/sales": (200, DATASET),
            "shop/queries": (200, ONE_ROW),
        }
        google = self

        class Handler(BaseHTTPRequestHandler):
            def answer(self) -> None:
                size = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(size) or b"{}")
                address = urlsplit(self.path)
                path = address.path.partition("/projects/")[2]
                said_in_it = dict(parse_qsl(address.query))
                said_in_it.pop("prettyPrint", None)
                google.asked.append((self.command, path, body | said_in_it))
                status, said = google.answers.get(path, (404, error("Not found")))
                self.send_response(status)
                self.end_headers()
                self.wfile.write(json.dumps(said).encode())

            do_GET = do_POST = answer

            def log_message(self, format: str, *args: object) -> None: ...

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.address = f"http://127.0.0.1:{self.server.server_port}"

    @property
    def queries(self) -> list[dict]:
        return [body for _, path, body in self.asked if path == "shop/queries"]


def error(message: str, reason: str = "invalid") -> dict:
    return {
        "error": {
            "message": message,
            "errors": [{"message": message, "reason": reason}],
        }
    }


@pytest.fixture
def google() -> Iterator[Google]:
    google = Google()
    Thread(target=google.server.serve_forever, args=[0.01], daemon=True).start()
    yield google
    google.server.shutdown()


@pytest.fixture
def backend():
    return get_backend("bigquery")


@pytest.fixture
def connect(backend, google):
    def connect(**credentials: object):
        asked = {"project": "shop", "dataset": "sales", "endpoint": google.address}
        return backend.open(backend.parse_credentials(asked | credentials))

    return connect


def test_it_is_an_engine_like_the_others(backend):
    assert isinstance(backend, DatabaseBackend)
    assert backend.dialect_name == "bigquery"


# ── A query ──────────────────────────────────────────────────────────────────


def test_every_query_has_a_limit_a_dataset_and_a_time_zone(backend, connect, google):
    assert backend.execute(connect(gb_per_query=2), "SELECT 1 AS n", None) == [(1,)]
    [asked] = google.queries
    assert asked["query"] == "SELECT 1 AS n"
    assert asked["useLegacySql"] is False
    assert asked["maximumBytesBilled"] == "2000000000"
    assert asked["defaultDataset"] == {"projectId": "shop", "datasetId": "sales"}
    assert asked["connectionProperties"] == [{"key": "time_zone", "value": "UTC"}]


def test_a_query_runs_where_the_dataset_is(backend, connect, google):
    """Without a place, Google can keep its text elsewhere for some time."""
    backend.execute(connect(), "SELECT 1", None)
    assert google.queries[0].get("location") == "EU"


def test_a_limit_is_there_when_nobody_gives_one(backend, connect, google):
    backend.execute(connect(), "SELECT 1", None)
    assert google.queries[0]["maximumBytesBilled"] == "25000000000"


def test_the_values_are_parameters_with_a_type(backend, connect, google):
    backend.execute(connect(), "SELECT ?, ?, ?, ?", ["it's", 12, True, None])
    params = google.queries[0]["queryParameters"]
    assert [
        (param["parameterType"]["type"], param["parameterValue"]["value"])
        for param in params
    ] == [("STRING", "it's"), ("INT64", "12"), ("BOOL", "true"), ("STRING", None)]


def test_the_same_question_is_not_paid_twice(backend, connect, google):
    """Google keeps no answer about a table for each day."""
    conn = connect()
    # A page can do what it wants with its rows.
    backend.execute(conn, "SELECT ? AS n", [1]).clear()
    assert backend.execute(conn, "SELECT ? AS n", [1]) == [(1,)]
    assert len(google.queries) == 1


@pytest.mark.parametrize("value", [2, "1", True])
def test_another_value_is_another_question(backend, connect, google, value):
    conn = connect()
    backend.execute(conn, "SELECT ? AS n", [1])
    backend.execute(conn, "SELECT ? AS n", [value])
    assert len(google.queries) == 2


def test_what_people_write_themselves_is_asked_each_time(backend, connect, google):
    conn = connect()
    for _ in range(2):
        assert backend.execute_with_columns(conn, "SELECT 1", None) == (["n"], [(1,)])
    assert len(google.queries) == 2


def test_a_moment_is_in_utc_and_does_not_say_so(backend, connect, google):
    """As the other engines give it."""
    google.answers["shop/queries"] = (
        200,
        {
            **ONE_ROW,
            "schema": {"fields": [{"name": "at", "type": "TIMESTAMP"}]},
            "rows": [{"f": [{"v": "1704103200000000"}]}],
        },
    )
    [[moment]] = backend.execute(connect(), "SELECT 1", None)
    assert (str(moment), moment.tzinfo) == ("2024-01-01 10:00:00", None)


def test_the_tables_of_each_day_are_read_with_their_dataset(backend, connect, google):
    """BigQuery wants it, even when it is the one of the connection."""
    google.answers["data/datasets/sales"] = (200, DATASET)
    backend.execute(connect(dataset="data.sales"), "SELECT 1 FROM `events_*`", None)
    assert google.queries[0]["query"] == "SELECT 1 FROM `data.sales.events_*`"


# ── What it costs ────────────────────────────────────────────────────────────


def test_a_query_that_costs_too_much_says_what_to_do(backend, connect, google):
    said = "Query exceeded limit for bytes billed: 25000000000. 43013636096 or higher required."
    google.answers["shop/queries"] = (400, error(said, "bytesBilledLimitExceeded"))
    with pytest.raises(TooMuchToRead) as stopped:
        backend.execute(connect(), "SELECT * FROM events", None)
    assert str(stopped.value) == (
        "This would read 43.1 GB, and this connection stops at 25 GB. "
        "Choose a shorter period, or a higher limit in the settings of the connection."
    )
    assert not backend.is_connection_error(stopped.value)


def test_a_page_says_why_it_has_no_answer(backend, connect, google):
    said = "Query exceeded limit for bytes billed: 1000000000. 9000000000 or higher required."
    google.answers["shop/queries"] = (400, error(said, "bytesBilledLimitExceeded"))
    db = AnalyticsDatabase(connect(gb_per_query=1), backend, events_cte=None)
    with api_over(db) as client:
        answer = client.get("/api/events")
    assert answer.status_code == 400
    assert answer.json()["detail"].startswith("This would read 9.0 GB")


def test_what_a_question_can_be_about_costs_nothing(backend, connect, google):
    """To look for numbers in the events would read them all, each time."""
    properties = [
        {"name": name, "path": f"said.{name}", "type": kind}
        for name, kind in (("price", "number"), ("plan", "string"))
    ]
    db = AnalyticsDatabase(
        connect(),
        backend,
        events_cte=None,
        custom_props=properties,
        custom_prop_exprs={one["name"]: one["path"] for one in properties},
    )
    with api_over(db) as client:
        answer = client.get("/api/pivot/options").json()
    assert [one["value"] for one in answer["numeric_dimensions"]] == ["price"]
    assert google.queries == []


def test_the_limit_of_a_day_is_said_as_google_says_it(backend, connect, google):
    said = "Quota exceeded: Your user exceeded quota for QueryUsagePerUserPerDay."
    google.answers["shop/queries"] = (403, error(said, "quotaExceeded"))
    with pytest.raises(TooMuchToRead) as stopped:
        backend.execute(connect(), "SELECT * FROM events", None)
    assert str(stopped.value) == said


def test_what_is_wrong_in_a_query_is_said_without_an_address(backend, connect, google):
    said = "Syntax error: Unexpected end of script at [1:7]"
    google.answers["shop/queries"] = (400, error(said, "invalidQuery"))
    with pytest.raises(Exception) as wrong:
        backend.execute(connect(), "SELECT", None)
    assert str(wrong.value) == said
    assert not backend.is_connection_error(wrong.value)


def test_the_test_of_a_connection_runs_nothing(backend, connect, google):
    google.answers["shop/queries"] = (
        200,
        {"jobReference": {"projectId": "shop", "jobId": "", "location": "EU"}},
    )
    backend.say_hello(connect())
    [asked] = google.queries
    assert asked["dryRun"] is True
    assert asked["location"] == "EU"


def test_the_columns_of_a_query_are_known_before_it_runs(backend, connect, google):
    google.answers["shop/queries"] = (
        200,
        {
            "jobReference": {"projectId": "shop", "jobId": ""},
            "schema": {
                "fields": [
                    {"name": "n", "type": "INTEGER"},
                    {
                        "name": "geo",
                        "type": "RECORD",
                        "fields": [{"name": "country", "type": "STRING"}],
                    },
                    {"name": "tags", "type": "STRING", "mode": "REPEATED"},
                ]
            },
        },
    )
    types = backend.get_column_types(connect(), "(\nSELECT 1\n) AS source")
    assert types == {
        "n": "INT64",
        "geo": "STRUCT",
        "geo.country": "STRING",
        "tags": "ARRAY",
    }
    assert [asked["dryRun"] for asked in google.queries] == [True]


def test_only_the_names_of_the_columns_cost_nothing(backend, connect, google):
    """Google bills "LIMIT 0" as it does the whole table."""
    google.answers["shop/queries"] = (
        200,
        {
            "jobReference": {"projectId": "shop", "jobId": ""},
            "schema": {"fields": [{"name": "user_id", "type": "STRING"}]},
        },
    )
    names = "SELECT * FROM events LIMIT 0"
    assert backend.execute_with_columns(connect(), names, None) == (["user_id"], [])
    assert [asked.get("dryRun") for asked in google.queries] == [True]


PEOPLE = {
    "tableReference": {"projectId": "shop", "datasetId": "sales", "tableId": "people"},
    "type": "TABLE",
    "schema": {
        "fields": [
            {"name": "name", "type": "STRING"},
            {"name": "said", "type": "JSON"},
            {"name": "is_vip", "type": "BOOLEAN"},
        ]
    },
}


def test_the_first_rows_are_read_without_a_query(backend, connect, google):
    """And without what no text can say."""
    google.answers |= {
        "shop/datasets/sales/tables/people": (200, PEOPLE),
        "shop/datasets/sales/tables/people/data": (
            200,
            {
                "rows": [
                    {"f": [{"v": "ann"}, {"v": "true"}]},
                    {"f": [{"v": None}, {"v": "false"}]},
                ]
            },
        ),
    }
    found = backend.first_rows(connect(), "people", 100)
    assert found == {"name": ["ann"], "said": [], "is_vip": ["true", "false"]}
    *_, (_, _, asked) = google.asked
    assert (asked["selectedFields"], asked["maxResults"]) == ("name,is_vip", "100")
    assert google.queries == []


def test_a_view_has_no_first_rows(backend, connect, google):
    google.answers["shop/datasets/sales/tables/people"] = (
        200,
        PEOPLE | {"type": "VIEW"},
    )
    assert backend.first_rows(connect(), "people", 100) is None


# ── Who asks ─────────────────────────────────────────────────────────────────

KEY = {
    "type": "service_account",
    "client_email": "reader@shop.example",
    "private_key": "-----BEGIN PRIVATE KEY-----\\nhunter2\\n-----END PRIVATE KEY-----\\n",
    "token_uri": "http://127.0.0.1:9/token",
}


def open_with(backend, **credentials: object):
    asked = {"project": "shop", "dataset": "sales", **credentials}
    return backend.open(backend.parse_credentials(asked))


@pytest.mark.parametrize(
    "key", ["hunter2", '{"private_key": "hunter2"}', '["hunter2"]']
)
def test_what_is_not_a_key_is_said_without_being_repeated(backend, key):
    with pytest.raises(ConnectionError, match="not the JSON key") as wrong:
        open_with(backend, service_account_key=key)
    assert "hunter2" not in repr(wrong.value)
    assert wrong.value.__cause__ is None
    assert wrong.value.__suppress_context__


def test_without_a_key_the_server_needs_an_account_of_its_own(backend):
    """No test has one, see the first ``conftest.py``."""
    with pytest.raises(ConnectionError, match="Paste the JSON key"):
        open_with(backend)


def test_the_token_can_only_read(backend, monkeypatch):
    """Whatever the roles of the account."""
    scopes = []

    def somebody(**asked: list[str]):
        scopes.extend(asked["scopes"])
        raise DefaultCredentialsError

    monkeypatch.setattr("google.auth.default", somebody)
    with pytest.raises(ConnectionError):
        open_with(backend)
    assert scopes == ["https://www.googleapis.com/auth/bigquery.readonly"]


def test_an_imitation_never_gets_the_key(connect, google):
    connect(service_account_key=json.dumps(KEY))
    assert google.asked == [("GET", "shop/datasets/sales", {})]


def test_a_dataset_that_is_not_there_is_no_connection(backend, connect, google):
    said = "Not found: Dataset shop:sales"
    google.answers["shop/datasets/sales"] = (404, error(said, "notFound"))
    with pytest.raises(ConnectionError) as missing:
        connect()
    assert str(missing.value) == said
    assert backend.is_connection_error(missing.value)


def test_the_address_of_a_connection_has_no_key(backend):
    credentials = backend.parse_credentials(
        {"project": "shop", "dataset": "sales", "service_account_key": "hunter2"}
    )
    assert backend.connection_string(credentials) == "bigquery://shop/sales"


@pytest.mark.parametrize("name", ["", "a`b", "a b", "a;b"])
def test_a_name_cannot_leave_its_quotes(name):
    with pytest.raises(ValidationError):
        BigQueryCredentials.model_validate({"project": "shop", "dataset": name})


# ── Its SQL ──────────────────────────────────────────────────────────────────


def test_a_property_is_a_column_a_field_or_a_key(backend):
    types = {
        "plan": "STRING",
        "geo": "STRUCT",
        "geo.country": "STRING",
        "geo.more": "JSON",
        "said": "JSON",
        "tags": "ARRAY",
    }
    assert {
        path: backend.resolve_prop_expr(path, types)
        for path in ("plan", "geo.country", "geo.more.a", "said.a.b-c", "said.$os")
    } == {
        "plan": "`plan`",
        "geo.country": "`geo`.`country`",
        "geo.more.a": "SAFE.JSON_VALUE(`geo`.`more`, '$.\"a\"')",
        "said.a.b-c": 'SAFE.JSON_VALUE(`said`, \'$."a"."b-c"\')',
        # The emulator refuses this one. BigQuery takes any key between double quotes.
        "said.$os": "SAFE.JSON_VALUE(`said`, '$.\"$os\"')",
    }
    for path in ("said", "tags"):
        whole = f"NULLIF(TO_JSON_STRING(`{path}`), 'null')"
        assert backend.resolve_prop_expr(path, types) == whole


def test_the_events_have_the_types_that_the_pages_compare(backend):
    events = backend.build_events_cte(
        "`t`", "uid", "at", "geo.city", [{"path": "said.plan"}, {"path": "timestamp"}]
    )
    assert events == (
        "(SELECT CAST(`uid` AS STRING) AS user_id, CAST(`at` AS TIMESTAMP) AS "
        "timestamp, CAST(`geo`.`city` AS STRING) AS event_name, `said` FROM `t` "
        "WHERE @in_period(`at`))"
    )


@pytest.mark.parametrize(
    ("query", "whole"),
    [
        ("SELECT 1", "WITH events AS (e) SELECT 1"),
        ("WITH a AS (b) SELECT 1", "WITH events AS (e), a AS (b) SELECT 1"),
        (
            "WITH RECURSIVE a AS (b) SELECT 1",
            "WITH RECURSIVE events AS (e), a AS (b) SELECT 1",
        ),
    ],
)
def test_the_events_come_before_the_query(backend, query, whole):
    assert backend.prepend_events_cte("(e)", query) == whole


def test_a_text_stays_on_its_line(backend):
    assert backend.text("a\nb'c\\") == "'a\\nb\\'c\\\\'"


@pytest.mark.parametrize(
    ("days", "loaded"),
    [
        ({"type": "DAY"}, "_PARTITIONTIME"),
        ({"type": "DAY", "field": "received_at"}, "`received_at`"),
        # The time of a month is its first day.
        ({"type": "MONTH"}, None),
        ({"type": "DAY", "field": "timestamp"}, None),
        (None, None),
    ],
)
def test_a_log_says_how_to_read_only_what_was_loaded_since(
    backend, connect, google, days, loaded
):
    """The rows that were just sent have no day yet."""
    name = {"projectId": "shop", "datasetId": "sales", "tableId": "tracks"}
    table = {"tableReference": name, "schema": {"fields": []}, "timePartitioning": days}
    google.answers |= {
        "shop/datasets/sales/tables": (200, {"tables": [table]}),
        "shop/datasets/sales/tables/tracks": (200, table),
    }
    [found] = backend.read_tables(connect())
    assert found.of_period == (
        f"(SELECT * FROM `tracks` WHERE {loaded} >= @first_day OR {loaded} IS NULL)"
        if loaded
        else ""
    )

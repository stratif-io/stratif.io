"""Umami is recognised in the databases that it knows, and is ready to use."""

import re

import pytest

from services.analytics.discovery.known.umami import _listed
from services.analytics.tests.engines.known.script import insert

SHOP, BLOG = (f"00000000-0000-4000-8000-00000000000{n}" for n in (1, 2))
ANN, BOB, BOB_AT_WORK, LOST, READER = (
    f"00000000-0000-4000-9000-00000000000{n}" for n in range(1, 6)
)
VISITORS = {
    ANN: ("FR", "laptop", None),
    BOB: ("US", "mobile", "bob"),
    BOB_AT_WORK: ("US", "desktop", "bob"),
    READER: ("DE", "desktop", None),
}
# When, who, the kind, the site, the page, the name, what it says.
EVENTS = [
    ("2026-01-05 09:00:00", ANN, 1, "shop.example", "/", None, {}),
    ("2026-01-05 09:01:00", ANN, 1, "shop.example", "/pricing", None, {}),
    ("2026-01-05 09:01:00", ANN, 2, "shop.example", "/pricing", "/pricing", {}),
    ("2026-01-05 09:01:01", ANN, 5, "shop.example", "/pricing", None, {}),
    (
        "2026-01-05 09:02:00",
        ANN,
        2,
        "shop.example",
        "/pricing",
        "sign up",
        {"plan": "pro", "Monthly price": 12.5, "vip": True, "country": "belgium"},
    ),
    ("2026-01-06 10:00:00", BOB, 1, "shop.example", "/", None, {}),
    # Sent while the page changes: it has the name of the next one.
    ("2026-01-06 10:00:00", BOB, 2, "shop.example", "/", "/pricing", {}),
    ("2026-01-07 11:00:00", BOB_AT_WORK, 1, "docs.shop.example", "/", None, {}),
    ("2026-01-08 12:00:00", LOST, 1, "docs.shop.example", "/start", None, {}),
    ("2026-01-08 12:00:00", READER, 1, "blog.example", "/hello", None, {}),
    # Umami did not always keep the name of the site.
    ("2026-01-01 12:00:00", READER, 1, None, "/hello", None, {}),
]
# Where some of them come from: another site, the same page, the other address.
REFERRERS = {0: "news.example", 1: "shop.example", 7: "shop.example"}

POSTGRESQL = """
    CREATE TABLE website (website_id uuid PRIMARY KEY, name varchar(100) NOT NULL,
        domain varchar(500), deleted_at timestamptz(6));
    CREATE TABLE session (session_id uuid PRIMARY KEY, website_id uuid NOT NULL,
        browser varchar(20), os varchar(20), device varchar(20), screen varchar(11),
        language varchar(35), country char(2), region varchar(20), city varchar(50),
        distinct_id varchar(50), created_at timestamptz(6) DEFAULT now());
    CREATE TABLE website_event (event_id uuid PRIMARY KEY, website_id uuid NOT NULL,
        session_id uuid NOT NULL, visit_id uuid NOT NULL,
        created_at timestamptz(6) DEFAULT now(), url_path varchar(500) NOT NULL,
        url_query varchar(500), utm_source varchar(255), utm_medium varchar(255),
        utm_campaign varchar(255), utm_content varchar(255), utm_term varchar(255),
        referrer_domain varchar(500), page_title varchar(500),
        event_type integer NOT NULL DEFAULT 1, event_name varchar(50),
        tag varchar(50), hostname varchar(100));
    CREATE TABLE event_data (event_data_id uuid PRIMARY KEY, website_id uuid NOT NULL,
        website_event_id uuid NOT NULL, data_key varchar(500) NOT NULL,
        string_value varchar(500), number_value decimal(19, 4),
        date_value timestamptz(6), data_type integer NOT NULL,
        created_at timestamptz(6) DEFAULT now())
"""
# Until Umami 3, that only knows PostgreSQL.
MYSQL = """
    CREATE TABLE website (website_id VARCHAR(36) PRIMARY KEY, name VARCHAR(100) NOT NULL,
        domain VARCHAR(500), deleted_at timestamp(0) NULL);
    CREATE TABLE session (session_id VARCHAR(36) PRIMARY KEY,
        website_id VARCHAR(36) NOT NULL, browser VARCHAR(20), os VARCHAR(20),
        device VARCHAR(20), screen VARCHAR(11), language VARCHAR(35), country CHAR(2),
        region CHAR(20), city VARCHAR(50), distinct_id VARCHAR(50),
        created_at timestamp(0) NULL DEFAULT CURRENT_timestamp(0));
    CREATE TABLE website_event (event_id VARCHAR(36) PRIMARY KEY,
        website_id VARCHAR(36) NOT NULL, session_id VARCHAR(36) NOT NULL,
        visit_id VARCHAR(36) NOT NULL,
        created_at timestamp(0) NULL DEFAULT CURRENT_timestamp(0),
        url_path VARCHAR(500) NOT NULL, url_query VARCHAR(500), utm_source VARCHAR(255),
        utm_medium VARCHAR(255), utm_campaign VARCHAR(255), utm_content VARCHAR(255),
        utm_term VARCHAR(255), referrer_domain VARCHAR(500), page_title VARCHAR(500),
        event_type INTEGER UNSIGNED NOT NULL DEFAULT 1, event_name VARCHAR(50),
        tag VARCHAR(50), hostname VARCHAR(100));
    CREATE TABLE event_data (event_data_id VARCHAR(36) PRIMARY KEY,
        website_id VARCHAR(36) NOT NULL, website_event_id VARCHAR(36) NOT NULL,
        data_key VARCHAR(500) NOT NULL, string_value VARCHAR(500),
        number_value DECIMAL(19, 4), date_value timestamp(0) NULL,
        data_type INTEGER UNSIGNED NOT NULL,
        created_at timestamp(0) NULL DEFAULT CURRENT_timestamp(0))
"""
CLICKHOUSE = """
    CREATE TABLE website_event (website_id UUID, session_id UUID, visit_id UUID,
        event_id UUID, hostname LowCardinality(String), browser LowCardinality(String),
        os LowCardinality(String), device LowCardinality(String),
        screen LowCardinality(String), language LowCardinality(String),
        country LowCardinality(String), region LowCardinality(String), city String,
        url_path String, url_query String, utm_source String, utm_medium String,
        utm_campaign String, utm_content String, utm_term String,
        referrer_domain String, page_title String, event_type UInt32,
        event_name String, tag String, distinct_id String,
        created_at DateTime('UTC')) ENGINE = MergeTree
        ORDER BY (website_id, session_id, created_at);
    CREATE TABLE event_data (website_id UUID, session_id UUID, event_id UUID,
        url_path String, event_name String, data_key String,
        string_value Nullable(String), number_value Nullable(Decimal(22, 4)),
        date_value Nullable(DateTime('UTC')), data_type UInt32,
        created_at DateTime('UTC')) ENGINE = MergeTree
        ORDER BY (website_id, event_id, data_key, created_at)
"""

# Its PostgreSQL, once a copy is in a warehouse: the identities are texts there.
COPY = re.sub(r" (PRIMARY KEY|NOT NULL|DEFAULT (now\(\)|1))", "", POSTGRESQL)
COPY = re.sub(r"\b(uuid|(var)?char\(\d+\))", "VARCHAR", COPY)
COPY = COPY.replace("timestamptz(6)", "TIMESTAMP")

TABLES = {
    "postgresql": POSTGRESQL,
    "mysql": MYSQL,
    "mariadb": MYSQL,
    "clickhouse": CLICKHOUSE,
    "snowflake": COPY,
    "databricks": COPY,
}


def _data(event_id: str, link: str, said: dict) -> list[dict]:
    """As Umami writes them: a number is also written as a text."""
    kinds = {str: 1, float: 2, bool: 3}
    return [
        {
            link: event_id,
            "website_id": SHOP,
            "data_key": key,
            "string_value": str(value).lower(),
            "number_value": value if type(value) is float else None,
            "data_type": kinds[type(value)],
        }
        for key, value in said.items()
    ]


def script(engine: str) -> str:
    has_sessions = engine != "clickhouse"
    steps = [TABLES[engine]]
    if has_sessions:
        steps += [
            insert("website", website_id=SHOP, name="The shop"),
            insert("website", website_id=BLOG, name="The blog"),
        ]
        steps += [
            insert(
                "session",
                session_id=session,
                website_id=BLOG if session == READER else SHOP,
                country=country,
                device=device,
                distinct_id=known_as,
            )
            for session, (country, device, known_as) in VISITORS.items()
        ]
    for number, (when, who, kind, host, page, name, said) in enumerate(EVENTS):
        event_id = f"00000000-0000-4000-a000-0000000000{number:02}"
        country, device, known_as = VISITORS.get(who, (None, None, None))
        visitor = {"country": country, "device": device, "distinct_id": known_as}
        event = {
            "event_id": event_id,
            "website_id": BLOG if who == READER else SHOP,
            "session_id": who,
            "visit_id": who,
            "created_at": when,
            "event_type": kind,
            "hostname": host,
            "url_path": page,
            "referrer_domain": REFERRERS.get(number),
            "event_name": name,
            **({} if has_sessions else visitor),
        }
        # ClickHouse has no NULL here: an empty text says that there is nothing.
        empty = None if has_sessions else ""
        steps.append(
            insert(
                "website_event",
                **{k: empty if v is None else v for k, v in event.items()},
            )
        )
        link = "website_event_id" if has_sessions else "event_id"
        for n, data in enumerate(_data(event_id, link, said)):
            own = {"event_data_id": f"00000000-0000-4000-b000-0000000000{n:02}"}
            steps.append(insert("event_data", **(own if has_sessions else {}), **data))
    return ";".join(steps)


@pytest.fixture(
    scope="module",
    params=[
        pytest.param(engine, marks=pytest.mark.xdist_group(engine)) for engine in TABLES
    ],
)
def connection(filled, request) -> str:
    return filled(request.param, script(request.param))


@pytest.fixture
def search(api, connection):
    def search(**answers: list[str]) -> dict:
        response = api.post(
            f"/api/connections/{connection}/discover", json={"answers": answers}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return search


@pytest.fixture
def ready(api, connection, search):
    """The connection, once the setup that was found is saved."""

    def ready(**answers: list[str]) -> dict:
        found = search(**answers)
        url = f"/api/connections/{connection}"
        saved = api.put(f"{url}/schema", json=found["settings"])
        assert saved.status_code == 200, saved.text
        saved = api.put(f"{url}/filters", json={"filter_fields": found["filters"]})
        assert saved.status_code == 200, saved.text
        return found

    return ready


def names(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_it_is_recognised_and_needs_no_answer(search):
    found = search()
    assert found["tool"] == "Umami"
    assert names(found) == {
        "shop.example/": 2,
        "shop.example/pricing": 1,
        "sign up": 1,
        "docs.shop.example/": 1,
        "docs.shop.example/start": 1,
    }
    assert found["preview"]["events"] == 6
    # Bob has two devices, and said who he was on both.
    assert found["preview"]["people"] == 3
    assert found["preview"]["first"][:10] == "2026-01-05"
    assert found["preview"]["last"][:10] == "2026-01-08"


def test_the_questions_have_a_first_answer(search):
    questions = {question["id"]: question for question in search()["questions"]}
    website = questions["website"]
    assert website["answer"] == [SHOP]
    assert [option["value"] for option in website["options"]] == [SHOP, BLOG]
    assert questions["counted"]["answer"] == ["pages", "events"]
    assert questions["pages"]["answer"] == ["address"]
    examples = [option["detail"] for option in questions["pages"]["options"]]
    assert examples == ["shop.example/pricing", "/pricing", "page view"]


def test_an_answer_changes_what_is_found(search):
    assert names(search(website=[BLOG])) == {"/hello": 2}
    assert names(search(pages=["one"], counted=["pages"])) == {"page view": 5}
    everything = search(pages=["path"], counted=["pages", "events", "repeats"])
    assert names(everything)["/pricing"] == 3


def test_it_says_on_which_sites_the_pages_are(search):
    """One example of a page is on one of them: the others would look forgotten."""
    assert search()["notes"][0] == (
        "The pages are on shop.example (60%) and docs.shop.example (40%). "
        "Add a filter on the hostname to see only one of them. "
        "Going from one to the other does not count as a referrer."
    )
    assert "hostname" not in " ".join(search(website=[BLOG])["notes"])


def test_a_long_list_of_sites_stops_at_the_third():
    hosts = {"a.example": 0.4, "b.example": 0.3, "c.example": 0.2, "d.example": 0.1}
    assert _listed(hosts) == (
        "a.example (40%), b.example (30%), c.example (20%) and others"
    )


def test_the_answers_are_kept_with_the_settings(search):
    """So that the next search starts from them, even if the first guess changed."""
    assert search(pages=["path"])["settings"]["answers"] == {
        "tool": ["Umami"],
        "website": [SHOP],
        "counted": ["pages", "events"],
        "pages": ["path"],
    }


def test_the_settings_read_the_query_and_no_table(search):
    settings = search()["settings"]
    assert (settings["events_table"], settings["events_query"][:6]) == ("", "SELECT")


def test_only_the_properties_that_say_something_are_kept(search):
    settings = search()["settings"]
    found = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert found == {
        "page": "string",
        "hostname": "string",
        "referrer": "string",
        "country": "string",
        "device": "string",
        "plan": "string",
        "Monthly price": "number",
        "vip": "boolean",
        "event_country": "string",
    }
    assert [prop["label"] for prop in search()["filters"]][:2] == ["Country", "Device"]


def test_the_pages_of_stratif_read_it(api, connection, ready):
    ready()

    def ask(page: str, **params) -> dict:
        answer = api.get(f"/api/{page}", params={"connection_id": connection, **params})
        assert answer.status_code == 200, answer.text
        return answer.json()

    steps = "shop.example/,shop.example/pricing,sign up"
    funnel = ask("path-funnel", events=steps)["data"]
    assert [step["users"] for step in funnel] == [2, 1, 1]
    by_plan = ask("pivot", row_dimensions="plan", measures="unique_users")
    assert {row["plan"]: row["unique_users"] for row in by_plan["data"]}["pro"] == 1
    # Ann is in France, and signs up for Belgium.
    countries = "country,event_country"
    asked = {"row_dimensions": countries, "measures": "count_events"}
    rows = ask("pivot", **asked, filters='{"country": "FR"}')["data"]
    assert {"country": "FR", "event_country": "belgium", "count_events": 1} in rows
    assert ask("users")["total"] == 3
    day = {"start_date": "2026-01-05", "end_date": "2026-01-05"}
    assert ask("mission-control/metric", metric="total_events", **day)["current"] == 3


def test_nobody_comes_from_the_site_itself(api, connection, ready):
    ready()
    asked = {"row_dimensions": "referrer", "measures": "count_events"}
    answer = api.get("/api/pivot", params={"connection_id": connection, **asked})
    assert {row["referrer"]: row["count_events"] for row in answer.json()["data"]} == {
        "news.example": 1,
        None: 5,
    }


def test_a_search_done_again_finds_the_same_properties(search):
    """The filters and the addresses of the pages name them by their id."""
    first, again = (search()["settings"]["custom_properties"] for _ in range(2))
    assert first == again

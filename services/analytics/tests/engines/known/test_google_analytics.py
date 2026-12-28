"""Google Analytics 4: a table for each day in BigQuery, with records and lists inside.

The tables have every column of https://support.google.com/analytics/answer/7029846.
"""

from datetime import UTC, datetime

import pytest

pytestmark = pytest.mark.xdist_group("bigquery")

VALUE = {
    "string_value": "STRING",
    "int_value": "INT64",
    "float_value": "FLOAT64",
    "double_value": "FLOAT64",
}
CAMPAIGN = {
    "campaign_id": "STRING",
    "campaign_name": "STRING",
    "source": "STRING",
    "medium": "STRING",
}
# A dictionary is a record, and a list is a repeated one.
COLUMNS = {
    "event_date": "STRING",
    "event_timestamp": "INT64",
    "event_name": "STRING",
    "event_params": [{"key": "STRING", "value": VALUE}],
    "event_previous_timestamp": "INT64",
    "event_value_in_usd": "FLOAT64",
    "event_bundle_sequence_id": "INT64",
    "event_server_timestamp_offset": "INT64",
    "user_id": "STRING",
    "user_pseudo_id": "STRING",
    "privacy_info": {
        "analytics_storage": "STRING",
        "ads_storage": "STRING",
        "uses_transient_token": "STRING",
    },
    "user_properties": [
        {"key": "STRING", "value": {**VALUE, "set_timestamp_micros": "INT64"}}
    ],
    "user_first_touch_timestamp": "INT64",
    "user_ltv": {"revenue": "FLOAT64", "currency": "STRING"},
    "device": {
        "category": "STRING",
        "mobile_brand_name": "STRING",
        "mobile_model_name": "STRING",
        "mobile_marketing_name": "STRING",
        "mobile_os_hardware_model": "STRING",
        "operating_system": "STRING",
        "operating_system_version": "STRING",
        "vendor_id": "STRING",
        "advertising_id": "STRING",
        "language": "STRING",
        "is_limited_ad_tracking": "STRING",
        "time_zone_offset_seconds": "INT64",
        "web_info": {
            "browser": "STRING",
            "browser_version": "STRING",
            "hostname": "STRING",
        },
    },
    "geo": {
        "city": "STRING",
        "country": "STRING",
        "continent": "STRING",
        "region": "STRING",
        "sub_continent": "STRING",
        "metro": "STRING",
    },
    "app_info": {
        "id": "STRING",
        "version": "STRING",
        "firebase_app_id": "STRING",
        "install_source": "STRING",
    },
    "traffic_source": {"name": "STRING", "medium": "STRING", "source": "STRING"},
    "stream_id": "STRING",
    "platform": "STRING",
    "ecommerce": {
        "total_item_quantity": "INT64",
        "purchase_revenue_in_usd": "FLOAT64",
        "purchase_revenue": "FLOAT64",
        "transaction_id": "STRING",
    },
    "items": [
        {"item_id": "STRING", "item_name": "STRING", "price": "FLOAT64"},
    ],
    "collected_traffic_source": {
        "manual_campaign_id": "STRING",
        "manual_campaign_name": "STRING",
        "manual_source": "STRING",
        "manual_medium": "STRING",
        "manual_term": "STRING",
        "manual_content": "STRING",
        "gclid": "STRING",
    },
    "is_active_user": "BOOL",
    "batch_event_index": "INT64",
    "batch_page_id": "INT64",
    "batch_ordering_id": "INT64",
    "session_traffic_source_last_click": {"manual_campaign": CAMPAIGN},
}


def _type(kind: str | dict | list) -> str:
    if isinstance(kind, list):
        return f"ARRAY<{_type(kind[0])}>"
    if isinstance(kind, dict):
        fields = ", ".join(f"{name} {_type(inside)}" for name, inside in kind.items())
        return f"STRUCT<{fields}>"
    return kind


def _value(kind: str | dict | list, said) -> str:
    if isinstance(kind, list):
        values = ", ".join(_value(kind[0], one) for one in said or [])
        return f"{_type(kind)}[{values}]"
    if said is None:
        return "NULL"
    if isinstance(kind, dict):
        assert said.keys() <= kind.keys()
        fields = [_value(inside, said.get(name)) for name, inside in kind.items()]
        return f"{_type(kind)}({', '.join(fields)})"
    return f"'{said}'" if kind == "STRING" else str(said)


def day(name: str, events: list[dict], without: tuple[str, ...] = ()) -> str:
    """A table of the export, with its events."""
    kinds = {column: kind for column, kind in COLUMNS.items() if column not in without}
    columns = ", ".join(f"{column} {_type(kind)}" for column, kind in kinds.items())
    rows = ", ".join(
        f"({', '.join(_value(kind, one.get(column)) for column, kind in kinds.items())})"
        for one in events
    )
    return f"CREATE TABLE {name} ({columns}); INSERT INTO {name} VALUES {rows}"


def said(**values: object) -> list[dict]:
    """``said(seats=3)``, as Google keeps it: a field for each type."""
    fields: dict[type, str] = {str: "string_value", int: "int_value"}
    return [
        {"key": key, "value": {fields.get(type(value), "double_value"): value}}
        for key, value in values.items()
    ]


def event(
    when: str, name: str, device: str | None, who: str | None = None, **more
) -> dict:
    params = more.pop("params", {})
    at = datetime.fromisoformat(when).replace(tzinfo=UTC)
    return {
        "event_timestamp": int(at.timestamp()) * 1_000_000,
        "event_name": name,
        "user_pseudo_id": device,
        "user_id": who,
        "platform": "WEB",
        "geo": {"country": "France", "city": ""},
        "device": {
            "category": "mobile" if device and "phone" in device else "desktop",
            "operating_system": "iOS",
            "web_info": {"browser": "Safari", "hostname": "shop.example"},
        },
        # Google adds these to everything.
        "event_params": said(ga_session_id=17, engaged_session_event=1, **params),
        **more,
    }


def page(when: str, path: str, device: str | None, **more) -> dict:
    params = {
        "page_location": f"https://shop.example{path}",
        "page_title": "The shop",
        **more.pop("params", {}),
    }
    return event(when, "page_view", device, params=params, **more)


GOOGLE = {
    "traffic_source": {"source": "google", "medium": "organic"},
    "collected_traffic_source": {"manual_source": "google", "manual_medium": "organic"},
}
# In one request: only their numbers say what came first.
ARRIVAL = [
    page(
        "2026-01-05 09:00:00",
        "/?a=1",
        "phone-1",
        batch_event_index=3,
        params={"page_referrer": "https://www.google.com/"},
        **GOOGLE,
    ),
    event("2026-01-05 09:00:00", "first_visit", "phone-1", batch_event_index=1),
    event("2026-01-05 09:00:00", "session_start", "phone-1", batch_event_index=2),
]
MONDAY = [
    *ARRIVAL,
    page(
        "2026-01-05 09:01:00",
        "/pricing#pro",
        "phone-1",
        params={"page_referrer": "https://shop.example/"},
    ),
    event("2026-01-05 09:01:30", "user_engagement", "phone-1"),
    event(
        "2026-01-05 09:02:00",
        "sign_up",
        "phone-1",
        "ann",
        params={"plan": "pro", "seats": 3, "code": 2026, "email": "ann@shop.example"},
        user_properties=said(role="admin"),
    ),
]
# The days are those of the property: in Paris, it was already the 6th.
TUESDAY = [page("2026-01-05 23:30:00", "/", "phone-2")]
WEDNESDAY = [
    page("2026-01-07 09:00:00", "/", "library"),
    event(
        "2026-01-07 09:05:00",
        "sign_up",
        "library",
        "cleo",
        params={"plan": "free", "seats": 1, "code": "WINTER"},
    ),
    event("2026-01-07 09:06:00", "sign_up", "library", "dan", params={"plan": "free"}),
    # Somebody who refused the cookies.
    page("2026-01-07 10:00:00", "/", None),
]
THURSDAY = [
    page("2026-01-08 10:00:00", "/", "laptop-1"),
    event(
        "2026-01-08 10:01:00",
        "purchase",
        "laptop-1",
        "ann",
        params={"value": 40.5, "transaction_id": "A-1"},
        ecommerce={"purchase_revenue": 40.5, "transaction_id": "A-1"},
    ),
]
FRIDAY = [
    page("2026-01-09 09:00:00", "/", "phone-2"),
    event(
        "2026-01-09 11:00:00",
        "screen_view",
        "phone-1",
        "ann",
        params={"firebase_screen": "Home", "firebase_screen_class": "HomeView"},
        platform="IOS",
        app_info={"version": "2.1"},
    ),
]
# On Friday, the table of Thursday that changed all day long is not deleted yet.
SHOP = ";".join(
    [
        day("events_20260105", MONDAY),
        day("events_20260106", TUESDAY),
        day("events_20260107", WEDNESDAY),
        day("events_20260108", THURSDAY),
        day("events_intraday_20260108", THURSDAY),
        day("events_intraday_20260109", FRIDAY),
    ]
)


@pytest.fixture(scope="module")
def connection(filled) -> str:
    return filled("bigquery", SHOP)


@pytest.fixture
def search(api, connection):
    def search(connection: str = connection, **answers: list[str]) -> dict:
        response = api.post(
            f"/api/connections/{connection}/discover", json={"answers": answers}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return search


@pytest.fixture
def use(api, search):
    """Saves what the search found."""

    def use(connection: str, **answers: list[str]) -> None:
        settings = search(connection, **answers)["settings"]
        saved = api.put(f"/api/connections/{connection}/schema", json=settings)
        assert saved.status_code == 200, saved.text

    return use


@pytest.fixture
def ready(use, connection) -> None:
    use(connection)


def names(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_it_is_recognised_and_a_day_counts_once(search):
    found = search()
    assert found["tool"] == "Google Analytics 4"
    assert names(found) == {
        "/": 5,
        "sign_up": 3,
        "/pricing": 1,
        "Home": 1,
        "purchase": 1,
    }


def test_what_people_do_before_they_sign_in_is_theirs(ready, run):
    """Ann has two devices. Cleo and Dan share one: nobody knows who opened its page."""
    rows = run("SELECT user_id, COUNT(*) FROM events GROUP BY 1 ORDER BY 1")
    assert dict(rows) == {"ann": 6, "cleo": 1, "dan": 1, "library": 1, "phone-2": 2}


def test_what_an_event_says_is_a_property(search):
    settings = search()["settings"]
    found = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert found == {
        "page": "string",
        "page_title": "string",
        "hostname": "string",
        "referrer": "string",
        "country": "string",
        "device": "string",
        "browser": "string",
        "os": "string",
        "platform": "string",
        "app_version": "string",
        "revenue": "number",
        "utm_source": "string",
        "utm_medium": "string",
        "first_source": "string",
        "first_medium": "string",
        "plan": "string",
        "seats": "number",
        "code": "string",
        "value": "number",
        "user_role": "string",
    }


def test_the_values_are_those_of_the_events(ready, ask):
    asked = {"row_dimensions": "event_name,code,user_role", "event_filter": "sign_up"}
    rows = ask("pivot", **asked, measures="sum:seats")["data"]
    assert {tuple(row.values()) for row in rows} == {
        ("sign_up", "2026", "admin", 3),
        ("sign_up", "WINTER", None, 1),
        ("sign_up", None, None, None),
    }
    assert ask("pivot", measures="sum:revenue")["data"] == [{"sum_revenue": 40.5}]
    rows = ask("pivot", row_dimensions="referrer", measures="count_events")["data"]
    # From a page of the site to another one, nobody comes from anywhere.
    assert {row["referrer"]: row["count_events"] for row in rows} == {
        "google.com": 1,
        None: 10,
    }


def test_the_events_of_one_request_keep_their_order(use, connection, run):
    use(connection, counted=["pages", "automatic"])
    first = run(
        "SELECT event_name FROM events WHERE user_id = 'ann' ORDER BY timestamp LIMIT 4"
    )
    assert first == [["first_visit"], ["session_start"], ["/"], ["/pricing"]]


def test_an_answer_changes_what_counts(search):
    questions = {question["id"]: question for question in search()["questions"]}
    assert questions["counted"]["answer"] == ["pages", "screens", "events"]
    assert names(search(counted=["pages"], pages=["one"])) == {"page view": 6}
    assert names(search(counted=["events"])) == {"sign_up": 3, "purchase": 1}
    everything = names(search(counted=["pages", "screens", "events", "automatic"]))
    assert everything["session_start"] == 1


def test_what_would_mislead_is_said(search):
    notes = " ".join(search()["notes"])
    assert "at least 10 MB for each day" in notes
    assert "refused the cookies" in notes
    assert "once they sign in on the same device" in notes


def test_the_pages_of_stratif_read_it(ready, ask):
    funnel = ask("path-funnel", events="/,sign_up,purchase")["data"]
    assert [step["users"] for step in funnel] == [3, 1, 1]


def test_without_streaming_only_the_days_of_the_period_are_read(
    api, filled, use, search
):
    """An event of this Monday is in the table of another year: nobody looks there."""
    lost = event("2026-01-05 12:00:00", "lost", "phone-9")
    days = [day("events_20250101", [lost]), day("events_20260105", MONDAY)]
    connection = filled("bigquery", ";".join(days))
    found = search(connection)
    assert names(found) == {"/": 1, "/pricing": 1, "sign_up": 1}
    notes = " ".join(found["notes"])
    assert "the day after" in notes
    assert "These numbers start on 2025-12-07" in notes
    use(connection)
    asked = {"connection_id": connection, "measures": "count_events"}
    period = {"start_date": "2026-01-05", "end_date": "2026-01-05"}
    for dates, count in (({}, 4), (period, 3)):
        rows = api.get("/api/pivot", params={**asked, **dates}).json()["data"]
        assert rows == [{"count_events": count}]


def test_streaming_alone_is_enough(filled, search):
    connection = filled("bigquery", day("events_intraday_20260109", FRIDAY))
    found = search(connection)
    assert found["tool"] == "Google Analytics 4"
    assert names(found) == {"/": 1, "Home": 1}


def test_an_old_export_has_fewer_columns(api, filled, search, use):
    """The campaign was a parameter. Here, the site also says nothing of who signs in."""
    said = {"source": "newsletter", "medium": "email"}
    events = [
        event("2022-01-05 09:00:00", "session_start", "phone-1", params=said),
        page("2022-01-05 09:00:00", "/", "phone-1", params=said),
        page("2022-01-05 09:01:00", "/pricing", "phone-1"),
    ]
    later = ("collected_traffic_source", "batch_event_index", "batch_page_id")
    connection = filled("bigquery", day("events_20220105", events, without=later))
    found = search(connection)
    assert names(found) == {"/": 1, "/pricing": 1}
    assert "a person is a browser, or a phone" in " ".join(found["notes"])
    use(connection)
    asked = {
        "connection_id": connection,
        "row_dimensions": "utm_source,utm_medium",
        "measures": "count_events",
    }
    rows = api.get("/api/pivot", params=asked).json()["data"]
    assert {tuple(row.values()) for row in rows} == {
        ("newsletter", "email", 1),
        (None, None, 1),
    }

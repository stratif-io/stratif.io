"""How much people do: a single thing, more of them, or something again another day."""

import json


def test_people_do_more_or_not_and_come_back_or_not(analyse):
    """Fay had come in December: only the period counts, and she did a single thing."""
    answer = analyse("engagement", by="utm_source")
    assert [column["name"] for column in answer["columns"]] == [
        "utm source",
        "People",
        "Did a single thing",
        "Did more on one day",
        "Came back on another day",
        "Share who did more than one thing",
        "Share who came back",
    ]
    assert answer["rows"] == [
        ["google", 3, 2, 0, 1, 1 / 3, 1 / 3],
        ["newsletter", 2, 0, 0, 2, 1, 1],
        [None, 1, 1, 0, 0, 0, 0],
    ]


def test_a_second_thing_on_the_same_day_is_no_return(analyse):
    """Eve signs up half an hour after her first visit, and only buys the next day."""
    answer = analyse("engagement", by="utm_source", end_date="2026-01-20")
    assert answer["rows"][1] == ["newsletter", 2, 0, 1, 1, 1, 0.5]


def test_the_conditions_choose_the_people_and_all_that_they_did_counts(analyse):
    """Ann came from the newsletter, then once from Google: she is no newcomer to it."""
    google = {"filters": '{"utm_source": "google"}'}
    answer = analyse("engagement", by="utm_source", **google)
    assert answer["rows"] == [["google", 4, 2, 0, 2, 0.5, 0.5]]


def test_the_first_thing_says_where_people_come_from(analyse, connected):
    """Of several ones at the same moment, one that says it, and always the same."""
    events = [
        {
            "user_id": who,
            "timestamp": f"2026-01-{day} {hour}:00:00",
            "event_name": "visit",
            "properties": json.dumps({"source": source} if source else {}),
        }
        for who, day, hour, source in (
            ("bob", "06", 10, "web"),
            ("bob", "07", 10, "zine"),
            ("ann", "06", 10, None),
            ("ann", "06", 10, "zine"),
            ("ann", "06", 11, "web"),
            ("cat", "06", 10, "zine"),
            ("cat", "06", 10, "web"),
            ("dan", "06", 10, None),
            ("eve", "06", 10, "zine"),
            ("fay", "06", 10, "zine"),
            ("gus", "06", 10, "blog"),
        )
    ]
    with connected("test_engagement_at_the_same_moment", events) as connection:
        answer = analyse("engagement", by="source", connection_id=connection)
    assert [row[:5] for row in answer["rows"]] == [
        ["zine", 3, 2, 1, 0],
        ["web", 2, 0, 1, 1],
        ["blog", 1, 1, 0, 0],
        [None, 1, 1, 0, 0],
    ]


SIGNED_OUT = """
    CREATE TABLE visits (
        user_id VARCHAR NULL, timestamp TIMESTAMP, event_name VARCHAR
    ) {options};
    INSERT INTO visits VALUES
        (NULL, '2026-01-06 10:00:00', 'visit'),
        (NULL, '2026-01-06 11:00:00', 'visit'),
        ('ann', '2026-01-06 12:00:00', 'visit')
"""


def test_an_event_without_a_person_is_nobody(api, analyse, filled, engine):
    options = "ENGINE = Memory" if engine == "clickhouse" else ""
    connection = filled(engine, SIGNED_OUT.format(options=options))
    url = f"/api/connections/{connection}/schema"
    found = api.get(f"{url}/detect").json()
    schema = {"events_table": found["events_table"], **found["suggestions"]}
    assert api.put(url, json=schema).status_code == 200
    answer = analyse("engagement", by="event_name", connection_id=connection)
    assert answer["rows"] == [["visit", 1, 1, 0, 0, 0, 0]]

"""The period of a page reaches what BigQuery reads, and never changes a number.

A day too many costs a little. A day too few is a wrong number: when a query is not
plainly about a period, everything is read.
"""

import re

import pytest

from services.analytics.backends.bigquery.period import in_period, written

EVENTS = f"WITH events AS (SELECT ts AS timestamp FROM t WHERE {in_period('`ts`')}) "
EVERYTHING = "(`ts` >= '0001-01-01' OR `ts` IS NULL)"
# From the 10th to the 20th, a day more on each side, and the last one whole.
THIS_PERIOD = "`ts` >= '2024-01-09' AND `ts` < '2024-01-22'"
START, END = "2024-01-10 00:00:00", "2024-01-20 23:59:59"


def condition(query: str, *params: object) -> str:
    """What the table is read with, for this query of a page."""
    whole = written(EVENTS + query, params)
    assert whole.endswith(f") {query}"), "the query of the page stays as it is"
    return whole.removeprefix("WITH events AS (SELECT ts AS timestamp FROM t WHERE ")[
        : -len(f") {query}")
    ]


@pytest.mark.parametrize(
    "query",
    [
        "SELECT COUNT(*) FROM events WHERE timestamp >= ? AND timestamp <= ?",
        "select count(*) from events where timestamp >= ? and timestamp <= ?",
        "SELECT 1 FROM events e WHERE e.timestamp >= ? AND e.timestamp <= ?",
        "SELECT 1 FROM events AS e WHERE e.timestamp >= ? AND e.timestamp < ?",
        "SELECT 1 FROM events WHERE events.timestamp >= ? AND `timestamp` <= ?",
        "SELECT 1 FROM events WHERE timestamp BETWEEN ? AND ? AND user_id = 'a'",
        "SELECT 1 FROM events WHERE LEFT(user_id, 1) = 'a' AND timestamp >= ? AND timestamp <= ?",
        "SELECT 1 FROM people p LEFT JOIN events e ON p.id = e.user_id WHERE e.timestamp >= ? AND e.timestamp <= ?",
        "SELECT 1 FROM events WHERE DATE(timestamp) >= ? AND DATE(timestamp) <= ?",
        "SELECT 1 FROM events WHERE timestamp >= ? /* AND ? */ AND timestamp <= ?",
        "SELECT 1 FROM events WHERE timestamp >= ? AND timestamp <= ? -- OR 1 = 1",
        """WITH a AS (
            SELECT EXTRACT(HOUR FROM timestamp) AS hour, '?' AS no
            FROM events
            WHERE timestamp >= ? AND timestamp <= ? AND event_name IN ('a', 'b')
            GROUP BY 1
        )
        SELECT * FROM a WHERE hour = 1 OR hour = 2""",
        """SELECT 1 FROM events WHERE timestamp >= ? AND timestamp <= ?
        AND (event_name = 'a' OR event_name = 'b')
        AND CASE WHEN user_id = 'a' OR user_id = 'b' THEN 1 END = 1""",
    ],
)
def test_a_period_reaches_the_table(query):
    assert condition(query, START, END) == THIS_PERIOD


@pytest.mark.parametrize(
    ("literal", "day"),
    [
        ("'2024-01-10'", "2024-01-09"),
        ('"2024-01-10"', "2024-01-09"),
        ("TIMESTAMP '2024-01-10 12:00:00'", "2024-01-09"),
        ("TIMESTAMP('2024-01-10T12:00:00.5')", "2024-01-09"),
    ],
)
def test_a_date_that_somebody_writes_counts_too(literal, day):
    query = f"SELECT 1 FROM events WHERE timestamp > {literal}"
    assert condition(query) == f"`ts` >= '{day}'"


def test_each_end_can_be_open():
    after = "SELECT 1 FROM events WHERE timestamp >= ?"
    assert condition(after, START) == "`ts` >= '2024-01-09'"
    before = "SELECT 1 FROM events WHERE timestamp < ?"
    assert condition(before, END) == "`ts` < '2024-01-22'"


def test_two_periods_are_read_as_a_long_one():
    query = """
        SELECT 1 FROM events WHERE timestamp >= ? AND timestamp <= ?
        UNION ALL SELECT 1 FROM events WHERE timestamp >= ? AND timestamp <= ?
    """
    days = ("2024-01-15", "2024-01-20", "2024-01-10", "2024-01-14")
    assert condition(query, *days) == THIS_PERIOD


@pytest.mark.parametrize(
    "query",
    [
        "SELECT DISTINCT event_name FROM events",
        "SELECT 1 FROM events WHERE timestamp >= ? OR user_id = 'a'",
        "SELECT 1 FROM events WHERE NOT timestamp >= ?",
        "SELECT 1 FROM events WHERE (timestamp >= ? OR user_id = 'a') AND 1 = 1",
        "SELECT 1 FROM events WHERE CASE WHEN 1 = 1 AND timestamp >= ? AND 2 = 2 THEN 0 END = 1",
        "SELECT 1 FROM events WHERE TIMESTAMP_ADD(timestamp, INTERVAL 1 DAY) >= ?",
        "SELECT 1 FROM events WHERE timestamp >= TIMESTAMP_ADD(?, INTERVAL -9 DAY)",
        "SELECT 1 FROM events WHERE timestamp >= ? - INTERVAL 9 DAY",
        "SELECT 1 FROM events WHERE timestamp >= (SELECT MIN(?) FROM t)",
        "SELECT 1 FROM events WHERE (SELECT timestamp >= ? FROM t)",
        "SELECT 1 FROM events WHERE 1 BETWEEN 0 AND 2 OR timestamp >= ?",
        "SELECT 1 FROM (events) WHERE timestamp >= ?",
        "SELECT 1 FROM events WHERE user_id >= ?",
        "SELECT user_id FROM events GROUP BY 1 HAVING MIN(timestamp) >= ?",
        "SELECT 1 FROM events QUALIFY timestamp >= ?",
        "SELECT 1 FROM (SELECT * FROM events) AS e WHERE timestamp >= ?",
        "SELECT 1 FROM events WHERE timestamp >= ? UNION ALL SELECT 1 FROM events",
        "SELECT 1 FROM events a JOIN events b USING (user_id) WHERE a.timestamp >= ?",
        "SELECT 1 FROM events a, events b WHERE a.timestamp >= ?",
        "SELECT 1 FROM events a WHERE a.timestamp >= ? AND EXISTS (SELECT 1 FROM events)",
        """SELECT 1 FROM events a WHERE a.timestamp >= '2024-01-10' AND EXISTS
        (SELECT 1 FROM events b WHERE a.timestamp >= ?)""",
        "SELECT COUNTIF(timestamp >= ?) FROM events",
        "SELECT 1 FROM ML.PREDICT(MODEL m, TABLE events), t WHERE timestamp >= ?",
    ],
)
def test_without_a_plain_period_everything_is_read(query):
    assert condition(query, START) == EVERYTHING


@pytest.mark.parametrize("value", ["2024-01-10 23:00:00-11", "10/01/2024", "", None, 9])
def test_a_date_that_we_cannot_read_is_no_limit(value):
    query = "SELECT 1 FROM events WHERE timestamp >= ?"
    assert condition(query, value) == EVERYTHING


COPY = f"(SELECT ts AS timestamp FROM t WHERE {in_period('`ts`')}) AS everybody"


def conditions(query: str, *params: object) -> list[str]:
    """What the table is read with, each time that the query has our events."""
    return re.findall(r"FROM t WHERE (.*)\) AS everybody", written(query, params))


def test_each_copy_of_the_events_has_its_own_days():
    """Some people are chosen in a period, and followed in the one of the page."""
    query = f"""
        WITH chosen AS (
            SELECT user_id AS person FROM {COPY}
            WHERE timestamp >= ? AND timestamp <= ? GROUP BY user_id
        ), kept AS (
            SELECT person FROM chosen JOIN {COPY}
            ON user_id = person WHERE timestamp >= ?
        ), events AS (
            SELECT * FROM {COPY}
            WHERE user_id IN (SELECT person FROM kept)
        )
        SELECT COUNT(*) FROM events WHERE timestamp >= ? AND timestamp <= ?
    """
    days = ("2023-01-10", "2023-01-20", "2023-01-15", START, END)
    assert conditions(query, *days) == [
        "`ts` >= '2023-01-09' AND `ts` < '2023-01-22'",
        "`ts` >= '2023-01-14'",
        THIS_PERIOD,
    ]


def test_events_that_are_not_plainly_ours_are_read_whole():
    query = f"""
        WITH events AS (
            SELECT user_id, MIN(timestamp) AS timestamp FROM {COPY}
            GROUP BY user_id
        )
        SELECT COUNT(*) FROM events WHERE timestamp >= ?
    """
    assert conditions(query, START) == [EVERYTHING]


def test_the_query_of_a_person_says_where_the_days_go():
    """Such as Google Analytics, that has a table per day: they can name the days."""
    source = """(
        -- @first_day is a comment here
        SELECT '@last_day' AS text, ts FROM t WHERE day BETWEEN @first_day AND @last_day
    )"""
    ours = f"(SELECT * FROM {source} AS source WHERE {in_period('`ts`')})"
    days = f"WITH events AS {ours} SELECT 1 FROM events WHERE timestamp >= ?"
    found = written(days, [START])
    assert "BETWEEN '2024-01-09' AND '9000-01-01'" in found
    assert "-- @first_day is" in found
    assert "'@last_day' AS text" in found


def test_a_query_without_a_place_for_the_days_stays_as_it_is():
    query = "SELECT '@in_period', ? FROM t"
    assert written(query, ["a"]) == query


def test_a_table_that_is_read_without_a_page_is_read_whole():
    query = f"SELECT 1 FROM orders WHERE {in_period('`ts`')}"
    assert written(query, []) == f"SELECT 1 FROM orders WHERE {EVERYTHING}"

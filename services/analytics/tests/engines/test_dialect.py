"""Contract tests: all 14 dialect methods must produce valid SQL strings."""

import pytest

from services.analytics.services.connection_executor import AnalyticsDatabase


def test_date_trunc_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.date_trunc("day", "ts")
    assert isinstance(result, str) and "ts" in result


def test_date_diff_days_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.date_diff_days("a", "b")
    assert isinstance(result, str) and "a" in result and "b" in result


def test_epoch_diff_seconds_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.epoch_diff_seconds("a", "b")
    assert isinstance(result, str) and "a" in result and "b" in result


@pytest.mark.parametrize(
    ("end", "is_longer"),
    [("10:30:00", 0), ("10:30:01", 1), ("10:30:59", 1), ("11:00:00", 1)],
)
def test_a_silence_is_longer_than_half_an_hour(backend_and_conn, end, is_longer):
    backend, conn = backend_and_conn
    earlier, later = (
        backend.as_timestamp(f"'2024-01-01 {hour}'") for hour in ("10:00:00", end)
    )
    longer = backend.interval_minutes_exceeded(earlier, later, 30)
    query = f"SELECT CASE WHEN {longer} THEN 1 ELSE 0 END"
    assert backend.execute(conn, query, None)[0][0] == is_longer


def test_string_concat_two_parts(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.string_concat("x", "y")
    assert isinstance(result, str) and "x" in result and "y" in result


def test_string_concat_three_parts(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.string_concat("x", "y", "z")
    assert isinstance(result, str) and "x" in result and "z" in result


def test_cast_to_text_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.cast_to_text("col")
    assert isinstance(result, str) and "col" in result


NESTED = {
    "postgresql": """CAST('{"device": "phone"}' AS JSONB)""",
    "snowflake": """PARSE_JSON('{"device": "phone"}')""",
    "clickhouse": "map('device', 'phone')",
    "duckdb": "{'device': 'phone'}",
    "databricks": "named_struct('device', 'phone')",
}


def test_a_key_is_read_beside_rows_that_have_nothing(backend_and_conn):
    backend, conn = backend_and_conn
    value = NESTED.get(backend.dialect_name, """'{"device": "phone"}'""")
    nothing, some = backend.nested(None), backend.nested(value)
    # Some engines take the type of the first two rows for all of them.
    rows = " UNION ALL ".join(
        f"SELECT {one} AS details" for one in (nothing, nothing, some)
    )
    key = backend.json_extract_string("details", "device")
    found = backend.execute(conn, f"SELECT {key} FROM ({rows}) AS clicks", None)
    assert sorted(str(value) for (value,) in found) == ["None", "None", "phone"]


def test_json_extract_string_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.json_extract_string("props", "key")
    assert isinstance(result, str) and ("props" in result or "key" in result)


def test_extract_hour_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_hour("ts")


def test_extract_day_of_week_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_day_of_week("ts")


def test_extract_year_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_year("ts")


def test_extract_month_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_month("ts")


def test_extract_week_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_week("ts")


def test_extract_quarter_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    assert "ts" in backend.extract_quarter("ts")


def test_date_trunc_result_executes(backend_and_conn):
    """date_trunc output must produce valid executable SQL."""
    backend, conn = backend_and_conn
    expr = backend.date_trunc("day", "timestamp")
    query = f"SELECT {expr} FROM test_events LIMIT 1"
    rows = backend.execute(conn, query, None)
    assert isinstance(rows, list)


def test_extract_hour_result_executes(backend_and_conn):
    backend, conn = backend_and_conn
    expr = backend.extract_hour("timestamp")
    query = f"SELECT {expr} FROM test_events LIMIT 1"
    rows = backend.execute(conn, query, None)
    assert len(rows) > 0
    assert isinstance(rows[0][0], (int, float))


@pytest.mark.parametrize(
    ("column", "text", "rows"),
    [
        ("event_name", "VIEW", 2),
        ("event_name", "_", 2),  # page_view, and not click
        ("event_name", "pa_e", 0),
        ("event_name", "%", 0),
        ("12345", "234", 3),  # an id is often a number
    ],
)
def test_contains_finds_a_text_as_it_is_written(backend_and_conn, column, text, rows):
    backend, conn = backend_and_conn
    query = f"SELECT COUNT(*) FROM test_events WHERE {backend.contains(column)}"
    assert backend.execute(conn, query, [text])[0][0] == rows


@pytest.mark.parametrize(
    ("value", "number"),
    [
        ("12", 12),
        ("'12.5'", 12.5),
        ("'-4e1'", -40),
        ("'free'", None),
        ("''", None),
        ("'12abc'", None),
        ("'NaN'", None),
        ("'Infinity'", None),
        ("'1e999'", None),
        ("NULL", None),
    ],
)
def test_to_number_reads_what_is_a_number(backend_and_conn, value, number):
    backend, conn = backend_and_conn
    query = f"SELECT {backend.to_number(value)}"
    assert backend.execute(conn, query, None)[0][0] == number


@pytest.mark.parametrize(
    "value", ["it's", "back\\slash", "100% ?", 'a "name"', "`é`", "a\\'b", ""]
)
def test_a_text_is_written_as_it_is(backend_and_conn, value):
    backend, conn = backend_and_conn
    query = f"SELECT {backend.text(value)}"
    assert backend.execute(conn, query, None)[0][0] == value
    query = f"SELECT {backend.text(value)}, COUNT(*) FROM test_events WHERE user_id = ?"
    assert tuple(backend.execute(conn, query, ["u1"])[0]) == (value, 2)


@pytest.mark.parametrize("seconds", ["1704103200", "1704103200000 / 1000"])
def test_from_epoch_counts_from_1970(backend_and_conn, seconds):
    backend, conn = backend_and_conn
    moment = backend.execute(conn, f"SELECT {backend.from_epoch(seconds)}", None)
    assert str(moment[0][0])[:19] == "2024-01-01 10:00:00"


@pytest.mark.parametrize("day", ["DATE('2024-01-01')", "'2024-01-01'"])
def test_a_day_is_a_moment(backend_and_conn, day):
    backend, conn = backend_and_conn
    moment = backend.execute(conn, f"SELECT {backend.as_timestamp(day)}", None)
    assert str(moment[0][0])[:19] == "2024-01-01 00:00:00"


@pytest.mark.parametrize(
    "text",
    ["2024-01-01 10:00:00", "2024-01-01T10:00:00Z", "2024-01-01T10:00:00.123456Z"],
)
def test_a_text_can_be_a_moment(backend_and_conn, text):
    backend, conn = backend_and_conn
    moment = backend.execute(conn, f"SELECT {backend.as_timestamp(f"'{text}'")}", None)
    assert str(moment[0][0])[:19] == "2024-01-01 10:00:00"


def test_add_days_goes_over_the_end_of_a_month(backend_and_conn):
    backend, conn = backend_and_conn
    day = backend.add_days("DATE('2024-02-28')", "n")
    query = f"SELECT {day} FROM (SELECT 2 AS n) AS days"
    assert str(backend.execute(conn, query, None)[0][0]) == "2024-03-01"


@pytest.mark.parametrize(
    ("unit", "day", "first_day"),
    [
        ("day", "2024-02-29", "2024-02-29"),
        ("week", "2024-03-03", "2024-02-26"),
        ("month", "2024-02-29", "2024-02-01"),
        ("quarter", "2024-03-31", "2024-01-01"),
        ("quarter", "2024-11-01", "2024-10-01"),
        ("year", "2024-12-31", "2024-01-01"),
    ],
)
def test_the_first_day_of_a_unit(backend_and_conn, unit, day, first_day):
    """A week starts on Monday."""
    backend, conn = backend_and_conn
    db = AnalyticsDatabase(conn, backend, None)
    found = db.execute(f"SELECT {db.first_day(unit, f"DATE('{day}')")}")
    assert str(found[0][0]) == first_day


def test_lead_reads_the_rows_that_follow(backend_and_conn):
    backend, conn = backend_and_conn
    window = "ORDER BY timestamp"
    next_one = backend.lead("event_name", 1, window)
    after_it = backend.lead("event_name", 2, window)
    query = f"SELECT {next_one}, {after_it} FROM test_events ORDER BY timestamp"
    first, second, _ = backend.execute(conn, query, None)
    assert (first[0], first[1], second[0]) == ("click", "page_view", "page_view")


def test_several_functions_can_share_a_window(backend_and_conn):
    backend, conn = backend_and_conn
    in_order, clause = backend.window("in_order", "PARTITION BY who ORDER BY n")
    leads = ", ".join(backend.lead("n", rows, in_order) for rows in (1, 2))
    rows = " UNION ALL ".join(f"SELECT 'ann' AS who, {n} AS n" for n in (1, 2, 3))
    query = f"SELECT n, {leads} FROM ({rows}) AS r WHERE n > 0 {clause} ORDER BY 1"
    assert backend.execute(conn, query, None)[0] == (1, 2, 3)


def test_what_has_no_value_comes_last(backend_and_conn):
    backend, conn = backend_and_conn
    rows = "SELECT 1 AS n UNION ALL SELECT NULL UNION ALL SELECT 2"
    query = f"SELECT n FROM ({rows}) AS r ORDER BY {backend.highest_first('n')}"
    assert [n for (n,) in backend.execute(conn, query, None)] == [2, 1, None]

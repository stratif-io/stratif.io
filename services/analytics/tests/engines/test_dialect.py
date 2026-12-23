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


def test_interval_minutes_exceeded_returns_string(backend_and_conn):
    backend, _ = backend_and_conn
    result = backend.interval_minutes_exceeded("a", "b", 30)
    # Backends may represent the threshold in minutes (30) or seconds (1800)
    assert isinstance(result, str) and ("30" in result or "1800" in result)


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

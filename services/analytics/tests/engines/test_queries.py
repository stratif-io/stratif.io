"""Contract tests: end-to-end query execution."""

import pytest


def test_simple_select(backend_and_conn):
    backend, conn = backend_and_conn
    rows = backend.execute(conn, "SELECT COUNT(*) FROM test_events", None)
    assert rows[0][0] == 3


def test_select_with_where(backend_and_conn):
    backend, conn = backend_and_conn
    rows = backend.execute(
        conn, "SELECT COUNT(*) FROM test_events WHERE event_name = ?", ["page_view"]
    )
    assert rows[0][0] == 2


def test_events_cte_builds_and_executes(backend_and_conn, stored):
    backend, conn = backend_and_conn
    cte_body = backend.build_events_cte(
        source=backend.table_expr(stored("test_events")),
        uid_field=stored("user_id"),
        ts_field=stored("timestamp"),
        en_field=stored("event_name"),
        custom_props=[],
    )
    query = backend.prepend_events_cte(cte_body, "SELECT COUNT(*) FROM events")
    rows = backend.execute(conn, query, None)
    assert rows[0][0] == 3


def test_trend_shape(backend_and_conn, stored):
    """Simulates a daily trend query using CTE + date_trunc."""
    backend, conn = backend_and_conn
    names = map(stored, ("user_id", "timestamp", "event_name"))
    table = backend.table_expr(stored("test_events"))
    cte_body = backend.build_events_cte(table, *names, [])
    date_bucket = backend.date_trunc("day", "timestamp")
    inner = f"SELECT {date_bucket} AS day, COUNT(*) AS cnt FROM events GROUP BY 1 ORDER BY 1"
    query = backend.prepend_events_cte(cte_body, inner)
    rows = backend.execute(conn, query, None)
    assert len(rows) >= 1
    assert rows[0][1] >= 1


def test_a_step_of_a_query_can_have_the_name_of_the_table(backend_and_conn, stored):
    backend, conn = backend_and_conn
    names = map(stored, ("user_id", "timestamp", "event_name"))
    table = backend.table_expr(stored("test_events"))
    people = """
        WITH test_events AS (SELECT DISTINCT user_id FROM events)
        SELECT COUNT(*) FROM test_events
    """
    events = backend.build_events_cte(table, *names, [])
    query = backend.prepend_events_cte(events, people)
    assert backend.execute(conn, query, None)[0][0] == 2


def test_string_concat_executes(backend_and_conn):
    backend, conn = backend_and_conn
    expr = backend.string_concat("user_id", "'-'", "event_name")
    query = f"SELECT {expr} FROM test_events LIMIT 1"
    rows = backend.execute(conn, query, None)
    assert len(rows) == 1
    assert "-" in str(rows[0][0])


@pytest.mark.parametrize("text", ["100%", "why?", "it''s 5%?", "a -- b?"])
def test_a_text_in_a_query_keeps_its_signs(backend_and_conn, text):
    """Drivers read ``%`` and we read ``?``: neither counts between quotes."""
    backend, conn = backend_and_conn
    query = f"SELECT '{text}', COUNT(*) FROM test_events WHERE event_name = ?"
    [(said, count)] = backend.execute(conn, query, ["click"])
    # Two quotes in a row are one, or none on Databricks.
    assert (said.replace("'", ""), count) == (text.replace("'", ""), 1)


def test_a_comment_in_a_query_keeps_its_signs(backend_and_conn):
    backend, conn = backend_and_conn
    query = """
        SELECT COUNT(*) -- isn't it 5%?
        FROM test_events /* don't you? */ WHERE event_name = ?
    """
    assert backend.execute(conn, query, ["click"])[0][0] == 1


def test_the_events_can_come_from_a_query(backend_and_conn, stored):
    backend, conn = backend_and_conn
    chosen = f"""
        SELECT * FROM {backend.table_expr(stored("test_events"))} -- all of them
        WHERE event_name LIKE '%view'
    """
    names = map(stored, ("user_id", "timestamp", "event_name"))
    events = backend.build_events_cte(f"(\n{chosen}\n) AS source", *names, [])
    question = "SELECT COUNT(*) FROM events WHERE user_id = ?"
    query = backend.prepend_events_cte(events, question)
    assert backend.execute(conn, query, ["u1"])[0][0] == 1

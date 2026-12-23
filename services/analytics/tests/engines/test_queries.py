"""Contract tests: end-to-end query execution."""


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
        source_table=stored("test_events"),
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
    names = map(stored, ("test_events", "user_id", "timestamp", "event_name"))
    cte_body = backend.build_events_cte(*names, [])
    date_bucket = backend.date_trunc("day", "timestamp")
    inner = f"SELECT {date_bucket} AS day, COUNT(*) AS cnt FROM events GROUP BY 1 ORDER BY 1"
    query = backend.prepend_events_cte(cte_body, inner)
    rows = backend.execute(conn, query, None)
    assert len(rows) >= 1
    assert rows[0][1] >= 1


def test_a_step_of_a_query_can_have_the_name_of_the_table(backend_and_conn, stored):
    backend, conn = backend_and_conn
    names = map(stored, ("test_events", "user_id", "timestamp", "event_name"))
    people = """
        WITH test_events AS (SELECT DISTINCT user_id FROM events)
        SELECT COUNT(*) FROM test_events
    """
    query = backend.prepend_events_cte(backend.build_events_cte(*names, []), people)
    assert backend.execute(conn, query, None)[0][0] == 2


def test_string_concat_executes(backend_and_conn):
    backend, conn = backend_and_conn
    expr = backend.string_concat("user_id", "'-'", "event_name")
    query = f"SELECT {expr} FROM test_events LIMIT 1"
    rows = backend.execute(conn, query, None)
    assert len(rows) == 1
    assert "-" in str(rows[0][0])

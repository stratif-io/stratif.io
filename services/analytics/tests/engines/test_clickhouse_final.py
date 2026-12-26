"""ClickHouse keeps the old versions of a row for a while: ``always_final`` hides them."""

import pytest

from services.analytics.backends.clickhouse import ClickHouseBackend

pytestmark = pytest.mark.xdist_group("clickhouse")

TWO_VERSIONS = """
    CREATE TABLE test_versions (user_id String, timestamp DateTime, event_name String)
    ENGINE = ReplacingMergeTree ORDER BY user_id;
    SYSTEM STOP MERGES test_versions;
    INSERT INTO test_versions VALUES ('ann', '2024-01-01 10:00:00', 'signup');
    INSERT INTO test_versions VALUES ('ann', '2024-01-01 10:00:00', 'signup');
    CREATE USER test_reader IDENTIFIED BY 'test' SETTINGS readonly = 1;
    GRANT SELECT ON *.* TO test_reader
"""
ANN_TWICE = "SELECT COUNT(*) FROM events AS a JOIN events AS b ON a.user_id = b.user_id"


@pytest.fixture(scope="module")
def opened(clickhouse_credentials):
    backend = ClickHouseBackend()

    def opened(**changes):
        given = {**clickhouse_credentials, **changes}
        return backend.open(backend.parse_credentials(given))

    conn = opened()
    for sql in TWO_VERSIONS.split(";"):
        backend.execute(conn, sql, None)
    yield opened
    backend.execute(conn, "DROP TABLE test_versions", None)
    backend.execute(conn, "DROP USER test_reader", None)


@pytest.mark.parametrize(
    "source",
    [
        "`test_versions`",
        "`test`.`test_versions`",
        "(\nSELECT * FROM test_versions AS v WHERE event_name <> 'x'\n) AS source",
    ],
)
@pytest.mark.parametrize(("always_final", "rows"), [(True, 1), (False, 4)])
def test_the_old_versions_are_hidden_everywhere(opened, source, always_final, rows):
    backend = ClickHouseBackend()
    events = backend.build_events_cte(source, "user_id", "timestamp", "event_name", [])
    query = backend.prepend_events_cte(events, ANN_TWICE)
    conn = opened(always_final=always_final)
    assert backend.execute(conn, query, None)[0][0] == rows
    assert backend.execute_with_columns(conn, query, None)[1][0][0] == rows


@pytest.mark.parametrize("source", ["`test_versions`", "`test`.`test_versions`"])
def test_an_account_that_cannot_change_its_settings_reads_the_table_so(opened, source):
    backend = ClickHouseBackend()
    events = backend.build_events_cte(source, "user_id", "timestamp", "event_name", [])
    query = backend.prepend_events_cte(events, ANN_TWICE)
    conn = opened(always_final=True, user="test_reader", password="test")
    assert backend.execute(conn, query, None)[0][0] == 1
    assert backend.execute_with_columns(conn, query, None)[1][0][0] == 1

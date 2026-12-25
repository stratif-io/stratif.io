"""Contract tests: connection open and error handling."""

import re
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from services.analytics.tests.engines.dataset import TABLE_NAME


def test_backend_has_dialect_name(backend_and_conn):
    backend, _ = backend_and_conn
    assert isinstance(backend.dialect_name, str) and len(backend.dialect_name) > 0


def test_backend_has_identifier_quote_char(backend_and_conn):
    backend, _ = backend_and_conn
    assert backend.identifier_quote_char in ('"', "`", "'")


def test_use_pool_is_bool(backend_and_conn):
    backend, _ = backend_and_conn
    assert isinstance(backend.use_pool, bool)


def test_is_connection_error_false_for_valueerror(backend_and_conn):
    backend, _ = backend_and_conn
    assert backend.is_connection_error(ValueError("nope")) is False


@pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("duckdb", "sqlite", "postgresql")
    ],
    indirect=True,
)
def test_no_query_can_write(api, connection):
    """On the engines where a session says it. On the others, it is up to the role."""
    answer = api.post(
        "/api/query-studio/execute",
        params={"connection_id": connection},
        json={"sql": f"DELETE FROM {TABLE_NAME} WHERE 1 = 0"},
    ).json()
    assert re.search("read-?only", answer["error"])


@pytest.mark.parametrize(
    "engine",
    [pytest.param("postgresql", marks=pytest.mark.xdist_group("postgresql"))],
    indirect=True,
)
def test_a_question_does_not_wait_for_a_long_one(api, connection):
    """PostgreSQL answers one query at a time on a connection: there are several."""

    def ask(sql):
        where = {"connection_id": connection}
        return api.post("/api/query-studio/execute", params=where, json={"sql": sql})

    with ThreadPoolExecutor() as threads:
        long = threads.submit(ask, "SELECT pg_sleep(1)")
        time.sleep(0.2)
        assert ask("SELECT 1").json()["rows"] == [[1]]
        assert not long.done()

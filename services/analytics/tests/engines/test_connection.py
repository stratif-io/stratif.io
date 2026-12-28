"""Contract tests: connection open and error handling."""

import re
import time
from concurrent.futures import ThreadPoolExecutor
from itertools import cycle

import pytest

from services.analytics.tests.engines.conftest import backend_of
from services.analytics.tests.engines.dataset import EVENTS, TABLE_NAME

PERIOD = {"start_date": "2023-01-01", "end_date": "2024-12-31"}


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


def test_a_query_that_is_refused_is_not_a_lost_connection(backend_and_conn):
    """It would run a second time, and hide what the database says."""
    backend, conn = backend_and_conn
    with pytest.raises(Exception) as refused:
        backend.execute(conn, "SELECT nothing FROM test_events", None)
    assert backend.is_connection_error(refused.value) is False


@pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("duckdb", "sqlite", "postgresql", "mysql")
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
    assert re.search("read[- ]?only", answer["error"], re.IGNORECASE)


@pytest.fixture
def one_for_all(engine, monkeypatch):
    """The pages of a connection share four of them: here, a single one."""
    monkeypatch.setattr(backend_of(engine), "_turn", cycle([0]))


where_connections_are_shared = pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("postgresql", "mysql", "mariadb")
    ],
    indirect=True,
)


@where_connections_are_shared
@pytest.mark.usefixtures("one_for_all")
def test_the_pages_do_not_wait_for_what_somebody_writes(engine, run, ask):
    sleep = "pg_sleep" if engine == "postgresql" else "SLEEP"
    with ThreadPoolExecutor() as threads:
        long = threads.submit(run, f"SELECT {sleep}(1)")
        time.sleep(0.2)
        assert ask("mission-control/metric", metric="total_events", **PERIOD)
        assert not long.done()


on_postgresql = pytest.mark.parametrize(
    "engine",
    [pytest.param("postgresql", marks=pytest.mark.xdist_group("postgresql"))],
    indirect=True,
)


@on_postgresql
@pytest.mark.usefixtures("one_for_all")
def test_what_somebody_sets_does_not_last(run, ask):
    run("SELECT set_config('search_path', 'nowhere', false)")
    assert run(f"SELECT COUNT(*) FROM {TABLE_NAME}") == [[len(EVENTS)]]
    answer = ask("mission-control/metric", metric="total_events", **PERIOD)
    assert answer["current"] == len(EVENTS)


@on_postgresql
def test_postgresql_does_not_compile_a_query_before_it_runs_it(run):
    """It took up to a second, and what it saves only shows on much longer queries."""
    assert run("SELECT current_setting('jit')") == [["off"]]

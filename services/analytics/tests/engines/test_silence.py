"""A warehouse that is not there, or that accepts the connection, then says nothing."""

import socket
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

import pytest

from services.analytics.api.connections import crud
from services.analytics.backends import postgresql

pytestmark = pytest.mark.xdist_group("postgresql")  # one worker, one product database


@pytest.fixture()
def threads():
    with ThreadPoolExecutor() as executor:
        yield executor


@pytest.fixture()
def silent_server(threads):
    """Closed before the threads, which it frees."""
    with socket.create_server(("127.0.0.1", 0)) as server:
        yield server


def at(port: int) -> dict:
    who = {"database": "d", "user": "u", "password": "p"}
    return {"host": "127.0.0.1", "port": port, **who}


@contextmanager
def connection_to(api, db_type: str, credentials: dict) -> Generator[str]:
    made = {"name": "silent", "db_type": db_type, "credentials": credentials}
    id = api.post("/api/connections/", json=made).json()["id"]
    yield id
    api.delete(f"/api/connections/{id}")


@pytest.fixture()
def silent_connection(api, silent_server):
    credentials = at(silent_server.getsockname()[1])
    with connection_to(api, "postgresql", credentials) as id:
        yield id


@pytest.mark.parametrize(
    ("db_type", "credentials", "reason"),
    [
        ("duckdb", {"file_path": "/nowhere/a.duckdb"}, "database does not exist"),
        ("sqlite", {"file_path": "/nowhere/a.db"}, "unable to open database file"),
        ("postgresql", at(port=1), "Connection refused"),
        ("clickhouse", {**at(port=1), "secure": False}, "Connection refused"),
    ],
)
def test_a_page_says_why_its_warehouse_is_not_there(api, db_type, credentials, reason):
    with connection_to(api, db_type, credentials) as id:
        answer = api.get("/api/events/top", params={"connection_id": id})
    assert (answer.status_code, reason in answer.text) == (503, True), answer.text


def test_a_file_that_moved_is_not_an_empty_database(api, tmp_path):
    """SQLite makes one, at an address where there is no file."""
    moved = tmp_path / "a.db"
    with connection_to(api, "sqlite", {"file_path": str(moved)}) as id:
        answer = api.get("/api/events/top", params={"connection_id": id})
    assert (answer.status_code, moved.exists()) == (503, False), answer.text


@pytest.mark.parametrize(
    "path",
    [
        "connections/{}/browse",
        "connections/{}/tables",
        "connections/{}/columns?table=events",
        "connections/{}/schema/detect",
        "connections/{}/filter-options",
        "connections/{}/field-options?field=country",
        "events?connection_id={}",
    ],
)
def test_nobody_else_waits_for_it(api, threads, silent_server, silent_connection, path):
    threads.submit(api.get, "/api/" + path.format(silent_connection))
    warehouse, _ = silent_server.accept()  # the request is now waiting for an answer
    with warehouse:
        health = threads.submit(api.get, "/api/health")
        assert health.result(timeout=2).status_code == 200


def test_testing_it_gives_up(
    api, threads, silent_server, silent_connection, monkeypatch
):
    monkeypatch.setitem(crud.TEST_SECONDS, "postgresql", 0.5)
    url = f"/api/connections/{silent_connection}/test"
    with ThreadPoolExecutor() as alone, silent_server:
        test = alone.submit(api.post, url)
        assert test.result(timeout=2).status_code == 408


def test_postgresql_gives_up(threads, silent_server, monkeypatch):
    monkeypatch.setattr(postgresql, "CONNECT_SECONDS", 2)
    where = {"host": "127.0.0.1", "port": silent_server.getsockname()[1]}
    backend = postgresql.PostgreSQLBackend()
    credentials = backend.parse_credentials(
        {"database": "d", "user": "u", "password": "p", **where}
    )
    error = threads.submit(backend.open, credentials).exception(timeout=4)
    assert backend.is_connection_error(error)

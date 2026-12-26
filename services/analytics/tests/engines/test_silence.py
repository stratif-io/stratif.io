"""A warehouse that accepts the connection, then says nothing."""

import socket
from concurrent.futures import ThreadPoolExecutor

import pytest

from services.analytics.api.connections import crud
from services.analytics.backends import mysql, postgresql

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


@pytest.fixture()
def silent_connection(api, silent_server):
    where = {"host": "127.0.0.1", "port": silent_server.getsockname()[1]}
    body = {"database": "d", "user": "u", "password": "p", **where}
    created = api.post(
        "/api/connections/",
        json={"name": "silent", "db_type": "postgresql", "credentials": body},
    )
    yield created.json()["id"]
    api.delete(f"/api/connections/{created.json()['id']}")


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


@pytest.mark.parametrize(
    ("engine", "backend"),
    [
        (postgresql, postgresql.PostgreSQLBackend()),
        (mysql, mysql.MySQLBackend()),
    ],
    ids=["postgresql", "mysql"],
)
def test_the_engine_gives_up(threads, silent_server, monkeypatch, engine, backend):
    monkeypatch.setattr(engine, "CONNECT_SECONDS", 2)
    where = {"host": "127.0.0.1", "port": silent_server.getsockname()[1]}
    credentials = backend.parse_credentials(
        {"database": "d", "user": "u", "password": "p", **where}
    )
    error = threads.submit(backend.open, credentials).exception(timeout=4)
    assert backend.is_connection_error(error)

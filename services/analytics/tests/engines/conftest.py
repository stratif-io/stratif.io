"""One database per engine, shared by every test in this folder.

DuckDB and SQLite are temporary files, PostgreSQL, MySQL, MariaDB and ClickHouse
containers, Snowflake, Databricks and BigQuery imitations. README.md says how to use a
real account.
"""

import asyncio
import os
import re
from collections.abc import Callable, Generator, Iterator
from contextlib import AbstractContextManager, ExitStack, contextmanager
from functools import partial
from typing import TYPE_CHECKING

import pytest
from starlette.testclient import TestClient

from services.analytics.backends import get_backend
from services.analytics.backends.base import DatabaseBackend
from services.analytics.config import settings
from services.analytics.main import app
from services.analytics.product_db.database import init_product_db, reset_engine
from services.analytics.tests.engines.bigquery_emulator import (
    emulated,
    stricter,
    translated,
)
from services.analytics.tests.engines.dataset import EVENTS, TABLE_NAME, EventRow
from services.analytics.tests.engines.loader import events_loaded, steps
from services.event_simulator.connections_config import load_connections_yaml

if TYPE_CHECKING:
    from services.analytics.tests.engines.databricks_stub import Workspace
    from services.analytics.tests.engines.snowflake_stub import Account

# One xdist worker per engine, so that each database starts only once.
ENGINES = [
    pytest.param(name, marks=pytest.mark.xdist_group(name))
    for name in (
        "duckdb",
        "sqlite",
        "postgresql",
        "mysql",
        "mariadb",
        "clickhouse",
        "snowflake",
        "databricks",
        "bigquery",
    )
]
# Two products for one type of connection: they do not read the same SQL.
DB_TYPES = {"mariadb": "mysql"}
# They live in the process of the tests, and are slow.
IMITATIONS = {"snowflake", "databricks"}

# Where the socket is inside the Docker VM, for the container that cleans up.
os.environ.setdefault("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "/var/run/docker.sock")


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """One xdist worker per file for an imitation: each worker can have its own."""
    for item in items:
        for group in list(item.iter_markers("xdist_group")):
            if group.args[0] in IMITATIONS:
                item.add_marker(pytest.mark.xdist_group(item.path.stem))


@pytest.fixture(scope="session", params=ENGINES)
def engine(request: pytest.FixtureRequest) -> str:
    return request.param


@pytest.fixture(scope="session")
def db_type(engine: str) -> str:
    return DB_TYPES.get(engine, engine)


# ── Real databases ───────────────────────────────────────────────────────────


@pytest.fixture(scope="session")
def credentials(engine: str, request: pytest.FixtureRequest) -> dict:
    """How to reach ``engine``, started the first time a test asks for it."""
    return request.getfixturevalue(f"{engine}_credentials")


@pytest.fixture(scope="session")
def duckdb_credentials(tmp_path_factory: pytest.TempPathFactory) -> dict:
    return {"file_path": str(tmp_path_factory.mktemp("duckdb") / "test.duckdb")}


@pytest.fixture(scope="session")
def sqlite_credentials(tmp_path_factory: pytest.TempPathFactory) -> dict:
    return {"file_path": str(tmp_path_factory.mktemp("sqlite") / "test.sqlite")}


@pytest.fixture(scope="session")
def postgresql_credentials() -> Iterator[dict]:
    from testcontainers.community.postgres import PostgresContainer

    _need_docker()
    with PostgresContainer("postgres:16-alpine") as server:
        yield {
            "host": server.get_container_host_ip(),
            "port": int(server.get_exposed_port(5432)),
            "database": server.dbname,
            "user": server.username,
            "password": server.password,
        }


@pytest.fixture(scope="session")
def mysql_credentials() -> Iterator[dict]:
    yield from _mysql("mysql:8.4")


@pytest.fixture(scope="session")
def mariadb_credentials() -> Iterator[dict]:
    yield from _mysql("mariadb:11.4")


def _mysql(image: str) -> Iterator[dict]:
    from testcontainers.community.mysql import MySqlContainer

    _need_docker()
    # The only account that can create a database.
    with MySqlContainer(image, username="root") as server:
        yield {
            "host": server.get_container_host_ip(),
            "port": int(server.get_exposed_port(3306)),
            "database": server.dbname,
            "user": server.username,
            "password": server.password,
        }


@pytest.fixture(scope="session")
def clickhouse_credentials() -> Iterator[dict]:
    from testcontainers.community.clickhouse import ClickHouseContainer

    _need_docker()
    image = ClickHouseContainer("clickhouse/clickhouse-server:24-alpine")
    # To make an account that can only read.
    with image.with_env("CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT", "1") as server:
        yield {
            "host": server.get_container_host_ip(),
            "port": int(server.get_exposed_port(8123)),
            "database": server.dbname,
            "user": server.username,
            "password": server.password,
            "secure": False,
        }


@pytest.fixture(scope="session")
def snowflake_account() -> "Iterator[Account]":
    """An imitation of an account, to which the real driver signs in."""
    from services.analytics.tests.engines import snowflake_stub

    with snowflake_stub.account() as account:
        yield account


@pytest.fixture(scope="session")
def snowflake_credentials(request: pytest.FixtureRequest) -> dict:
    """The account of connections.yaml if there is one, an imitation otherwise."""
    if account := _from_connections_yaml("snowflake"):
        return account
    return request.getfixturevalue("snowflake_account").credentials


@pytest.fixture(scope="session")
def databricks_workspace() -> "Iterator[Workspace]":
    """An imitation of a workspace, to which the real driver signs in."""
    from services.analytics.tests.engines.databricks_stub import Workspace

    with Workspace().open() as workspace:
        yield workspace


@pytest.fixture(scope="session")
def databricks_credentials(request: pytest.FixtureRequest) -> Iterator[dict]:
    """The workspace of connections.yaml if there is one, an imitation otherwise."""
    from databricks.sql import client, result_set, utils
    from databricks.sql.backend import thrift_backend

    with pytest.MonkeyPatch.context() as patched:
        # The driver reads its answers in another way without it, as in the image.
        for module in (client, result_set, utils, thrift_backend):
            patched.setattr(module, "pyarrow", None)
        if account := _from_connections_yaml("databricks"):
            yield account
        else:
            yield request.getfixturevalue("databricks_workspace").credentials


@pytest.fixture(scope="session")
def bigquery_credentials() -> Iterator[dict]:
    """The account of connections.yaml if there is one, an emulator otherwise."""
    if account := _from_connections_yaml("bigquery"):
        yield account
        return

    _need_docker()
    with stricter(), emulated("tests") as credentials:
        yield credentials


@pytest.fixture(scope="session")
def is_slow(credentials: dict) -> bool:
    """The emulator of BigQuery needs a minute for what the others do in a second."""
    return "endpoint" in credentials


def _need_docker() -> None:
    """Without Docker, skip on a laptop but fail in CI."""
    import docker
    from docker.errors import DockerException

    try:
        docker.from_env().ping()
    except DockerException:
        if os.environ.get("CI"):
            raise
        pytest.skip("Docker is not running")


def _from_connections_yaml(engine: str) -> dict | None:
    try:
        config = load_connections_yaml()["backends"][engine]
    except (FileNotFoundError, KeyError):
        return None
    return config["credentials"] if config.get("enabled") else None


# ── The API, connected to one of them ────────────────────────────────────────


@pytest.fixture(scope="session")
def api(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    """The whole API, with a product database of its own."""
    database = tmp_path_factory.mktemp("product") / "product.db"
    with pytest.MonkeyPatch.context() as patched:
        patched.setattr(settings, "product_db_url", f"sqlite+aiosqlite:///{database}")
        reset_engine()
        asyncio.run(init_product_db())
        reset_engine()
        with TestClient(app) as client:
            yield client
        reset_engine()


Connected = Callable[[str, list[EventRow]], AbstractContextManager[str]]


@pytest.fixture(scope="session")
def connected(api: TestClient, db_type: str, credentials: dict) -> Connected:
    """Connects to events of your own: ``with connected("test_orders", events)``.

    The table is dropped at the end, on a real account too: keep the ``test_``.
    """
    return partial(_connected, api, db_type, credentials)


@pytest.fixture(scope="session")
def connected_to_duckdb(api: TestClient, duckdb_credentials: dict) -> Connected:
    """The same on DuckDB, whatever the engine: to compare the others with it."""
    return partial(_connected, api, "duckdb", duckdb_credentials)


@contextmanager
def _connected(
    api: TestClient, db_type: str, credentials: dict, table: str, events: list[EventRow]
) -> Generator[str]:
    with events_loaded(db_type, credentials, table, events):
        created = api.post(
            "/api/connections/",
            json={"name": db_type, "db_type": db_type, "credentials": credentials},
        )
        assert created.status_code == 201, created.text
        connection = created.json()["id"]
        url = f"/api/connections/{connection}/schema"
        found = api.get(f"{url}/detect", params={"events_table": table})
        assert found.status_code == 200, found.text
        detected = found.json()
        configured = api.put(
            url,
            json={
                "events_table": detected["events_table"],
                "custom_properties": detected["proposed_custom_properties"],
                **detected["suggestions"],
            },
        )
        assert configured.status_code == 200, configured.text
        yield connection
        api.delete(f"/api/connections/{connection}")


@pytest.fixture(scope="session")
def connection(connected) -> Iterator[str]:
    """A connection to the dataset, configured as the setup screen does it."""
    with connected(TABLE_NAME, EVENTS) as connection:
        yield connection


@pytest.fixture
def ask(api: TestClient, connection: str) -> Callable[..., dict]:
    """The answer of a page: ``ask("users", search="ann")``."""

    def ask(page: str, **params: str) -> dict:
        asked = {"connection_id": connection, **params}
        response = api.get(f"/api/{page}", params=asked)
        assert response.status_code == 200, response.text
        return response.json()

    return ask


@pytest.fixture
def run(api: TestClient, connection: str) -> Callable[[str], list[list]]:
    """The rows of a query, as the Query Studio gives them."""

    def run(sql: str) -> list[list]:
        answer = api.post(
            "/api/query-studio/execute",
            params={"connection_id": connection},
            json={"sql": sql},
        ).json()
        assert not answer["error"], answer["error"]
        return answer["rows"]

    return run


@pytest.fixture(scope="module")
def filled(api, request, tmp_path_factory) -> Iterator[Callable[[str, str], str]]:
    """A connection to a database of its own: ``filled("sqlite", "CREATE TABLE …")``.

    Snowflake and Databricks give a schema, BigQuery a dataset. It is dropped at the end.
    """
    connections, after = [], ExitStack()
    module = request.module.__name__.rpartition("test_")[-1]

    def empty(engine: str, credentials: dict, name: str) -> dict:
        if "file_path" in credentials:
            return {"file_path": str(tmp_path_factory.mktemp(engine) / name)}
        if "endpoint" in credentials:
            return after.enter_context(emulated(name))
        place = "SCHEMA" if {"schema", "dataset"} & credentials.keys() else "DATABASE"
        # With its tables: somebody can have stopped the tests before their end.
        whole = "CASCADE" if place == "SCHEMA" else ""
        key = "dataset" if "dataset" in credentials else place.lower()
        drop = f"DROP {place} IF EXISTS {name} {whole}"
        run(engine, credentials, drop)
        run(engine, credentials, f"CREATE {place} {name}")
        after.callback(run, engine, credentials, drop)
        return {**credentials, key: name}

    def run(engine: str, credentials: dict, script: str) -> None:
        backend = backend_of(engine)
        script = translated(script) if engine == "bigquery" else script
        conn = backend.open(backend.parse_credentials(credentials), read_only=False)
        for step in steps(engine, _as_written_for(engine, script)):
            backend.execute(conn, step, None)
        conn.close()

    def filled(engine: str, script: str) -> str:
        name = f"test_{module}_{len(connections) + 1}"
        credentials = request.getfixturevalue(f"{engine}_credentials")
        credentials = empty(engine, credentials, name)
        run(engine, credentials, script)
        db_type = DB_TYPES.get(engine, engine)
        body = {"name": name, "db_type": db_type, "credentials": credentials}
        connections.append(api.post("/api/connections/", json=body).json()["id"])
        return connections[-1]

    with after:
        yield filled
        for connection in connections:
            api.delete(f"/api/connections/{connection}")


def _as_written_for(engine: str, script: str) -> str:
    """MySQL wants the length of a text, and its TIMESTAMP stops in 2038.

    A script made for MySQL writes ``timestamp``, in small letters, and keeps it.
    """
    if DB_TYPES.get(engine, engine) != "mysql":
        return script
    script = re.sub(r"VARCHAR(?!\()", "VARCHAR(255)", script)
    return script.replace("TIMESTAMP", "DATETIME(6)")


# ── Backends alone ───────────────────────────────────────────────────────────


def backend_of(engine: str) -> DatabaseBackend:
    return get_backend(DB_TYPES.get(engine, engine))


@pytest.fixture(scope="session", params=ENGINES)
def backend_and_conn(request: pytest.FixtureRequest) -> tuple:
    """A backend and an open connection to three rows in ``test_events``."""
    return backend_of(request.param), request.getfixturevalue(f"{request.param}_conn")


@pytest.fixture
def stored(backend_and_conn: tuple) -> Callable[[str], str]:
    """A name as the engine keeps it: Snowflake turns it into capitals."""
    return str.upper if backend_and_conn[0].dialect_name == "snowflake" else str


THREE_EVENTS = """
    CREATE TABLE test_events (
        user_id VARCHAR, timestamp {timestamp}, event_name VARCHAR, properties VARCHAR
    ) {options};
    INSERT INTO test_events VALUES
        ('u1', '2024-01-01 10:00:00', 'page_view', '{{"page": "/home"}}'),
        ('u1', '2024-01-01 10:05:00', 'click', '{{"element": "btn"}}'),
        ('u2', '2024-01-02 09:00:00', 'page_view', '{{"page": "/about"}}')
"""


def _seeded(
    engine: str, credentials: dict, timestamp: str = "TIMESTAMP", options: str = ""
) -> Iterator:
    backend = backend_of(engine)
    conn = backend.open(backend.parse_credentials(credentials), read_only=False)
    backend.execute(conn, "DROP TABLE IF EXISTS test_events", None)
    script = THREE_EVENTS.format(timestamp=timestamp, options=options)
    script = translated(script) if engine == "bigquery" else script
    for step in steps(engine, _as_written_for(engine, script)):
        backend.execute(conn, step, None)
    yield conn
    backend.execute(conn, "DROP TABLE test_events", None)
    conn.close()


@pytest.fixture(scope="session")
def duckdb_conn(tmp_path_factory: pytest.TempPathFactory) -> Iterator:
    file = tmp_path_factory.mktemp("duckdb") / "backend.duckdb"
    yield from _seeded("duckdb", {"file_path": str(file)})


@pytest.fixture(scope="session")
def sqlite_conn(tmp_path_factory: pytest.TempPathFactory) -> Iterator:
    file = tmp_path_factory.mktemp("sqlite") / "backend.sqlite"
    yield from _seeded("sqlite", {"file_path": str(file)}, timestamp="TEXT")


@pytest.fixture(scope="session")
def postgresql_conn(postgresql_credentials: dict) -> Iterator:
    yield from _seeded("postgresql", postgresql_credentials)


@pytest.fixture(scope="session")
def mysql_conn(mysql_credentials: dict) -> Iterator:
    yield from _seeded("mysql", mysql_credentials)


@pytest.fixture(scope="session")
def mariadb_conn(mariadb_credentials: dict) -> Iterator:
    yield from _seeded("mariadb", mariadb_credentials)


@pytest.fixture(scope="session")
def clickhouse_conn(clickhouse_credentials: dict) -> Iterator:
    options = "ENGINE = MergeTree() ORDER BY timestamp"
    yield from _seeded("clickhouse", clickhouse_credentials, "DateTime", options)


@pytest.fixture(scope="session")
def snowflake_conn(snowflake_credentials: dict) -> Iterator:
    yield from _seeded("snowflake", snowflake_credentials, "TIMESTAMP_NTZ")


@pytest.fixture(scope="session")
def bigquery_conn(bigquery_credentials: dict) -> Iterator:
    yield from _seeded("bigquery", bigquery_credentials)


@pytest.fixture(scope="session")
def databricks_conn(databricks_credentials: dict) -> Iterator:
    yield from _seeded("databricks", databricks_credentials)

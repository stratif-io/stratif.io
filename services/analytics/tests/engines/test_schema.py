"""Contract tests: schema introspection."""

import pytest

from services.analytics.backends import get_backend
from services.analytics.backends.base import TableInfo


def test_get_tables_returns_list(backend_and_conn):
    backend, conn = backend_and_conn
    tables = backend.get_tables(conn)
    assert isinstance(tables, list)
    assert len(tables) > 0


def test_test_events_table_exists(backend_and_conn):
    backend, conn = backend_and_conn
    tables = backend.get_tables(conn)
    lower_tables = [t.lower() for t in tables]
    assert "test_events" in lower_tables


def test_get_columns_for_browse(backend_and_conn, stored):
    backend, conn = backend_and_conn
    cols = backend.get_columns_for_browse(conn, stored("test_events"))
    assert isinstance(cols, list)
    lower = [c.lower() for c in cols]
    assert "user_id" in lower
    assert "timestamp" in lower
    assert "event_name" in lower


def test_table_exists_true(backend_and_conn, stored):
    backend, conn = backend_and_conn
    assert backend.table_exists(conn, stored("test_events")) is True


def test_table_exists_false(backend_and_conn):
    backend, conn = backend_and_conn
    assert backend.table_exists(conn, "definitely_does_not_exist_xyz") is False


def tables_of(backend, conn) -> dict[str, TableInfo]:
    return {table.name.lower(): table for table in backend.read_tables(conn)}


def test_every_table_is_read_with_its_columns(backend_and_conn):
    backend, conn = backend_and_conn
    table = tables_of(backend, conn)["test_events"]
    names = [column.name.lower() for column in table.columns]
    assert names == ["user_id", "timestamp", "event_name", "properties"]
    count = f"SELECT COUNT(*) FROM {backend.table_expr(table.name)}"
    assert backend.execute(conn, count, None)[0][0] == 3


@pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("duckdb", "postgresql", "clickhouse", "snowflake")
    ],
)
def test_a_table_elsewhere_has_the_name_of_its_schema(engine, elsewhere):
    backend, conn = elsewhere
    table = tables_of(backend, conn)["test_elsewhere.orders"]
    assert [column.name.lower() for column in table.columns] == ["id"]
    count = f"SELECT COUNT(*) FROM {backend.table_expr(table.name)}"
    assert backend.execute(conn, count, None)[0][0] == 0


@pytest.fixture
def elsewhere(engine, request):
    backend, conn = get_backend(engine), request.getfixturevalue(f"{engine}_conn")
    schema = "DATABASE" if engine == "clickhouse" else "SCHEMA"
    options = "ENGINE = Memory" if engine == "clickhouse" else ""
    for sql in (
        f"CREATE {schema} test_elsewhere",
        f"CREATE TABLE test_elsewhere.orders (id INTEGER) {options}",
        # Snowflake goes to the schema it has just created.
        *(["USE SCHEMA PUBLIC"] if engine == "snowflake" else []),
    ):
        backend.execute(conn, sql, None)
    yield backend, conn
    for sql in (
        "DROP TABLE test_elsewhere.orders",
        f"DROP {schema} test_elsewhere",
    ):
        backend.execute(conn, sql, None)


@pytest.fixture
def linked(engine, request):
    backend, conn = get_backend(engine), request.getfixturevalue(f"{engine}_conn")
    for sql in (
        "CREATE TABLE test_people (id INTEGER PRIMARY KEY)",
        "CREATE TABLE test_orders (buyer INTEGER REFERENCES test_people(id), "
        "payer INTEGER REFERENCES test_people, n INTEGER)",
    ):
        backend.execute(conn, sql, None)
    yield backend, conn
    for sql in ("DROP TABLE test_orders", "DROP TABLE test_people"):
        backend.execute(conn, sql, None)


@pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("duckdb", "sqlite", "postgresql")
    ],
)
def test_the_links_between_the_tables_are_read(engine, linked):
    tables = tables_of(*linked)
    assert tables["test_orders"].links == {
        "buyer": ("test_people", "id"),
        "payer": ("test_people", "id"),
    }
    assert tables["test_people"].links == {}


COMPUTED = """
    CREATE TABLE deeds (
        person String, moment DateTime, deed String, typed String EPHEMERAL,
        city String MATERIALIZED 'Paris', day Date ALIAS toDate(moment)
    ) ENGINE = Memory
"""


@pytest.mark.parametrize(
    "engine", [pytest.param("clickhouse", marks=pytest.mark.xdist_group("clickhouse"))]
)
def test_the_setup_knows_the_columns_that_a_table_computes(api, filled, engine):
    """ClickHouse leaves them out of ``*``, and reads them by their name.

    ``typed`` is only there to be written: no query can read it.
    """
    url = f"/api/connections/{filled(engine, COMPUTED)}/schema"
    settings = {
        "events_table": "deeds",
        "user_id_field": "person",
        "timestamp_field": "moment",
        "event_name_field": "deed",
    }
    assert api.put(url, json=settings).status_code == 200
    known = ["person", "moment", "deed", "city", "day"]
    assert api.get(f"{url}/columns").json()["columns"] == known
    detected = api.get(f"{url}/detect", params={"events_table": "deeds"}).json()
    assert [column["name"] for column in detected["columns"]] == known

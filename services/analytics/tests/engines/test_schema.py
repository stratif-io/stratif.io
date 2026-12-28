"""Contract tests: schema introspection."""

import pytest

from services.analytics.api.connections.browse import _tables as tree_of
from services.analytics.backends.base import TableInfo
from services.analytics.tests.engines.conftest import backend_of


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


def test_a_view_is_proposed_as_a_table(backend_and_conn):
    backend, conn = backend_and_conn
    backend.execute(conn, "DROP VIEW IF EXISTS test_view", None)
    backend.execute(conn, "CREATE VIEW test_view AS SELECT * FROM test_events", None)
    try:
        assert "test_view" in [name.lower() for name in backend.get_tables(conn)]
        assert "test_view" in [
            table["name"].lower() for table in tree_of(backend, conn)
        ]
    finally:
        backend.execute(conn, "DROP VIEW test_view", None)


def tables_of(backend, conn) -> dict[str, TableInfo]:
    return {table.name.lower(): table for table in backend.read_tables(conn)}


def test_every_table_is_read_with_its_columns(backend_and_conn):
    backend, conn = backend_and_conn
    table = tables_of(backend, conn)["test_events"]
    names = [column.name.lower() for column in table.columns]
    assert names == ["user_id", "timestamp", "event_name", "properties"]
    count = f"SELECT COUNT(*) FROM {backend.table_expr(table.name)}"
    assert backend.execute(conn, count, None)[0][0] == 3


def on(*engines: str) -> pytest.MarkDecorator:
    """Only on these engines."""
    marked = [pytest.param(e, marks=pytest.mark.xdist_group(e)) for e in engines]
    return pytest.mark.parametrize("engine", marked)


@on("duckdb", "postgresql", "clickhouse", "snowflake", "databricks")
def test_a_table_elsewhere_has_the_name_of_its_schema(engine, elsewhere):
    backend, conn = elsewhere
    table = tables_of(backend, conn)["test_elsewhere.orders"]
    assert [column.name.lower() for column in table.columns] == ["id"]
    count = f"SELECT COUNT(*) FROM {backend.table_expr(table.name)}"
    assert backend.execute(conn, count, None)[0][0] == 0


@on("snowflake", "databricks")
def test_the_table_that_somebody_chooses_elsewhere_is_the_one_that_is_read(
    engine, elsewhere
):
    """Even when the schema in use has a table with the same name."""
    backend, conn = elsewhere
    names = [table["full_name"] for table in tree_of(backend, conn)]
    [chosen] = [n for n in names if n.lower().endswith("test_elsewhere.test_events")]
    found = backend.detect_schema(conn, chosen)
    assert found.events_table == chosen
    assert [column.name.lower() for column in found.columns] == ["code"]
    assert backend.get_columns_for_browse(conn, chosen) == [found.columns[0].name]
    # And the other way round.
    here = backend.detect_schema(conn, "test_events").columns
    assert [column.name.lower() for column in here][-1] == "properties"


@pytest.fixture
def elsewhere(engine, request):
    backend, conn = backend_of(engine), request.getfixturevalue(f"{engine}_conn")
    schema = "DATABASE" if engine == "clickhouse" else "SCHEMA"
    options = "ENGINE = Memory" if engine == "clickhouse" else ""
    whole = "" if engine == "clickhouse" else "CASCADE"
    dropped = f"DROP {schema} IF EXISTS test_elsewhere {whole}"
    tables = {"orders": "id INTEGER", "test_events": "code INTEGER"}
    for sql in (
        dropped,
        f"CREATE {schema} test_elsewhere",
        *(
            f"CREATE TABLE test_elsewhere.{name} ({columns}) {options}"
            for name, columns in tables.items()
        ),
        # Snowflake goes to the schema it has just created.
        *(["USE SCHEMA PUBLIC"] if engine == "snowflake" else []),
    ):
        backend.execute(conn, sql, None)
    yield backend, conn
    backend.execute(conn, dropped, None)


LINKS = """buyer INTEGER REFERENCES test_people(id),
    payer INTEGER REFERENCES test_people, n INTEGER"""
# MySQL reads none of these: it wants them apart from the columns.
LINKS_APART = """buyer INTEGER, payer INTEGER, n INTEGER,
    FOREIGN KEY (buyer) REFERENCES test_people(id),
    FOREIGN KEY (payer) REFERENCES test_people(id)"""


@pytest.fixture
def linked(engine, request):
    backend, conn = backend_of(engine), request.getfixturevalue(f"{engine}_conn")
    links = LINKS_APART if engine in ("mysql", "mariadb") else LINKS
    tables = ("orders", "people", "tickets", "seats")
    dropped = [f"DROP TABLE IF EXISTS test_{table}" for table in tables]
    for sql in (
        *dropped,
        "CREATE TABLE test_people (id INTEGER PRIMARY KEY)",
        f"CREATE TABLE test_orders ({links})",
        "CREATE TABLE test_seats (hall INTEGER, seat INTEGER, PRIMARY KEY (hall, seat))",
        "CREATE TABLE test_tickets (hall INTEGER, seat INTEGER, "
        "FOREIGN KEY (hall, seat) REFERENCES test_seats (hall, seat))",
    ):
        backend.execute(conn, sql, None)
    yield backend, conn
    for sql in dropped:
        backend.execute(conn, sql, None)


@on("duckdb", "sqlite", "postgresql", "mysql", "mariadb", "databricks")
def test_the_links_between_the_tables_are_read(engine, linked):
    tables = tables_of(*linked)
    assert tables["test_orders"].links == {
        "buyer": ("test_people", "id"),
        "payer": ("test_people", "id"),
    }
    assert tables["test_people"].links == {}
    # A column alone is not enough to find the seat.
    assert tables["test_tickets"].links == {}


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

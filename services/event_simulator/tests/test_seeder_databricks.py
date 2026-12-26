"""Unit tests for DatabricksSeeder."""

from __future__ import annotations

from datetime import UTC, datetime
from unittest.mock import MagicMock, patch

import pyarrow
import pyarrow.parquet
import pytest

from services.analytics.backends import get_backend
from services.analytics.tests.engines import databricks_stub
from services.event_simulator.seeder import SeedConfig
from services.event_simulator.seeder_databricks import DatabricksSeeder


@pytest.fixture
def mock_connect():
    """Patch databricks.sql.connect and return the mock connection/cursor."""
    mock_cursor = MagicMock()
    mock_conn = MagicMock()
    mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
    with patch("services.event_simulator.seeder_databricks.sql") as mock_sql:
        mock_sql.connect.return_value.__enter__ = MagicMock(return_value=mock_conn)
        mock_sql.connect.return_value.__exit__ = MagicMock(return_value=False)
        yield mock_sql, mock_conn, mock_cursor


CREDS = {
    "server_hostname": "adb-123.azuredatabricks.net",
    "http_path": "/sql/1.0/warehouses/abc123",
    "access_token": "dapiTEST",
    "table_name": "stratifio_events",
}


@pytest.fixture
def seeder():
    with (
        patch(
            "services.event_simulator.seeder_databricks.get_databricks_credentials",
            return_value=CREDS,
        ),
        patch(
            "services.event_simulator.seeder_databricks.load_connections_yaml",
            return_value={},
        ),
    ):
        return DatabricksSeeder(config=SeedConfig(seed_users=2, seed_days=1))


def test_create_events_table_uses_struct_and_map_columns(seeder, mock_connect):
    mock_sql, mock_conn, mock_cursor = mock_connect
    seeder._conn = mock_conn

    seeder._create_events_table()

    calls = [c[0][0] for c in mock_cursor.execute.call_args_list]
    assert any("DROP TABLE" in sql for sql in calls)
    assert any("USING DELTA" in sql for sql in calls)
    ddl = next(sql for sql in calls if "CREATE TABLE" in sql)
    assert "MAP<STRING, STRING>" in ddl
    assert "STRUCT<" in ddl
    # properties is MAP, traits and context are STRUCTs
    assert "properties" in ddl
    assert "traits" in ddl
    assert "context" in ddl


def test_insert_events_no_op_on_empty(seeder, mock_connect):
    mock_sql, mock_conn, mock_cursor = mock_connect
    seeder._conn = mock_conn

    seeder._insert_events([])

    mock_cursor.execute.assert_not_called()
    mock_cursor.executemany.assert_not_called()


def test_seed_overwrites_schema_by_default(seeder, mock_connect):
    mock_sql, mock_conn, mock_cursor = mock_connect

    seeder.seed()

    calls = [c[0][0] for c in mock_cursor.execute.call_args_list]
    assert any("DROP TABLE" in sql for sql in calls)
    assert any("CREATE TABLE" in sql for sql in calls)


def test_seed_skips_schema_when_overwrite_false(mock_connect):
    with (
        patch(
            "services.event_simulator.seeder_databricks.get_databricks_credentials",
            return_value=CREDS,
        ),
        patch(
            "services.event_simulator.seeder_databricks.load_connections_yaml",
            return_value={},
        ),
    ):
        seeder = DatabricksSeeder(
            config=SeedConfig(seed_users=2, seed_days=1),
            overwrite_schema=False,
        )
    mock_sql, mock_conn, mock_cursor = mock_connect

    seeder.seed()

    calls = [c[0][0] for c in mock_cursor.execute.call_args_list]
    assert not any("DROP TABLE" in sql for sql in calls)
    assert not any("CREATE TABLE" in sql for sql in calls)


CREDS_WITH_VOLUME = {
    **CREDS,
    "catalog": "workspace",
    "schema": "default",
    "staging_volume": "seeds",
}


@pytest.fixture
def seeder_with_volume():
    with (
        patch(
            "services.event_simulator.seeder_databricks.get_databricks_credentials",
            return_value=CREDS_WITH_VOLUME,
        ),
        patch(
            "services.event_simulator.seeder_databricks.load_connections_yaml",
            return_value={},
        ),
    ):
        return DatabricksSeeder(config=SeedConfig(seed_users=2, seed_days=1))


# As the simulator makes them.
_FAKE_EVENT = (
    "user-1",
    "PageView",
    datetime(2024, 1, 1, 10, 0, 0, 829730, UTC),
    {"page": "/"},
    "srv",
    {
        "first_name": "A",
        "last_name": "B",
        "phone": "",
        "email": "a@b.com",
        "date_of_birth": "",
    },
    {
        "country": "US",
        "city": "NY",
        "timezone": "EST",
        "device_type": "desktop",
        "browser": "Chrome",
        "os": "macOS",
        "screen_resolution": "1920x1080",
        "referrer": "",
    },
)


def test_seed_uses_parquet_mode_when_staging_volume_set(
    seeder_with_volume, mock_connect
):
    mock_sql, mock_conn, mock_cursor = mock_connect

    with (
        patch.object(seeder_with_volume, "_bulk_load_parquet") as mock_bulk,
        patch.object(
            seeder_with_volume, "events_via_engine", return_value=iter([[_FAKE_EVENT]])
        ),
    ):
        seeder_with_volume.seed()

    mock_bulk.assert_called_once()
    events_arg = mock_bulk.call_args[0][0]
    assert len(events_arg) > 0


def test_seed_uses_insert_mode_when_no_staging_volume(seeder, mock_connect):
    mock_sql, mock_conn, mock_cursor = mock_connect

    with patch.object(seeder, "_bulk_load_parquet") as mock_bulk:
        seeder.seed()

    mock_bulk.assert_not_called()


def test_bulk_load_volume_path_uses_catalog_schema_volume(
    seeder_with_volume, mock_connect
):
    """_bulk_load_parquet must PUT/COPY/REMOVE at /Volumes/{catalog}/{schema}/{volume}/."""
    mock_sql, mock_conn, mock_cursor = mock_connect
    seeder_with_volume._conn = mock_conn

    tmp_obj = MagicMock()
    tmp_obj.name = "/tmp/seed_events.parquet"
    with (
        patch("pandas.DataFrame.to_parquet"),
        patch(
            "services.event_simulator.seeder_databricks.tempfile.NamedTemporaryFile"
        ) as mock_tmp,
        patch("services.event_simulator.seeder_databricks.Path"),
    ):
        mock_tmp.return_value.__enter__ = MagicMock(return_value=tmp_obj)
        mock_tmp.return_value.__exit__ = MagicMock(return_value=False)
        seeder_with_volume._bulk_load_parquet([_FAKE_EVENT])

    all_sql = " ".join(c[0][0] for c in mock_cursor.execute.call_args_list)
    assert "/Volumes/workspace/default/seeds/" in all_sql
    assert "PUT" in all_sql
    assert "COPY INTO" in all_sql
    assert "FILEFORMAT = PARQUET" in all_sql
    assert "REMOVE" in all_sql


def test_the_fast_way_takes_the_dates_of_the_simulator(
    seeder_with_volume, mock_connect, tmp_path
):
    """Moments in UTC, to the microsecond: Databricks refuses the nanoseconds."""
    seeder_with_volume._conn = mock_connect[1]
    file = tmp_path / "events.parquet"
    with (
        patch("services.event_simulator.seeder_databricks.Path"),
        patch(
            "services.event_simulator.seeder_databricks.tempfile.NamedTemporaryFile"
        ) as temporary,
    ):
        temporary.return_value.__enter__.return_value.name = str(file)
        seeder_with_volume._bulk_load_parquet([_FAKE_EVENT])
    [moment] = pyarrow.parquet.read_table(file).column("timestamp")
    assert moment.type == pyarrow.timestamp("us", "UTC")
    assert moment.as_py() == _FAKE_EVENT[2]


@pytest.fixture
def workspace():
    """The imitation of the tests of the engines. It refuses more than 255 parameters."""
    creds = {
        "host": databricks_stub.HOST,
        "http_path": databricks_stub.HTTP_PATH,
        "token": databricks_stub.TOKEN,
        "catalog": "workspace",
        "schema": "sales",
        "table_name": "stratifio_events",
    }
    module = "services.event_simulator.seeder_databricks"
    with (
        pytest.MonkeyPatch.context() as patched,
        patch(f"{module}.get_databricks_credentials", return_value=creds),
        patch(f"{module}.load_connections_yaml", return_value={}),
    ):
        imitation = databricks_stub.Workspace()
        imitation.patch(patched)
        imitation.create_schema("workspace.sales")
        yield creds


def read(creds: dict, sql: str) -> list[tuple]:
    """As the app does it."""
    backend = get_backend("databricks")
    conn = backend.open(backend.parse_credentials(creds))
    return backend.execute(conn, sql, None)


def test_the_app_finds_every_event(workspace):
    stats = DatabricksSeeder(SeedConfig(seed_users=100, seed_days=30)).seed()
    assert stats["total_events"] > 1000
    counted = "SELECT COUNT(*), COUNT(DISTINCT user_id) FROM stratifio_events"
    assert read(workspace, counted) == [(stats["total_events"], stats["total_users"])]


def test_an_event_is_read_as_it_was_made(workspace):
    """To the millisecond."""
    seeder = DatabricksSeeder(SeedConfig(seed_users=1, seed_days=1))
    with patch.object(seeder, "events_via_engine", return_value=iter([[_FAKE_EVENT]])):
        seeder.seed()
    [found] = read(
        workspace,
        "SELECT user_id, event_name, timestamp, properties['page'], server, "
        "traits.email, context.country FROM stratifio_events",
    )
    user, name, moment, properties, server, traits, context = _FAKE_EVENT
    assert found == (
        user,
        name,
        moment.replace(microsecond=829000),
        properties["page"],
        server,
        traits["email"],
        context["country"],
    )


def test_seed_returns_stats(seeder, mock_connect):
    mock_sql, mock_conn, mock_cursor = mock_connect

    fake_events = [_FAKE_EVENT, (_FAKE_EVENT[0], "Purchase") + _FAKE_EVENT[2:]]
    with patch.object(seeder, "events_via_engine", return_value=iter([fake_events])):
        stats = seeder.seed()

    assert "total_events" in stats
    assert "total_users" in stats
    assert "new_users" in stats
    assert "returning_users" in stats
    assert "power_users" in stats
    assert "completed_purchases" in stats
    assert stats["total_events"] == 2
    assert stats["total_users"] == 1
    assert stats["completed_purchases"] == 1

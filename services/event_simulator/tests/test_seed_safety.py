"""`uv run seed` must never destroy a table it does not own."""

import json
import os
import sqlite3
import subprocess
import sys

import duckdb
import pytest

from services.event_simulator.seeder_clickhouse import ClickHouseSeeder
from services.event_simulator.seeder_databricks import DatabricksSeeder
from services.event_simulator.seeder_mysql import MySQLSeeder
from services.event_simulator.seeder_postgresql import PostgreSQLSeeder
from services.event_simulator.seeder_snowflake import SnowflakeSeeder

WAREHOUSE_SEEDERS = [
    PostgreSQLSeeder,
    MySQLSeeder,
    ClickHouseSeeder,
    SnowflakeSeeder,
    DatabricksSeeder,
]


class RecordingConnection:
    """Stands in for any driver: remembers the SQL, runs nothing."""

    def __init__(self) -> None:
        self.sql: list[str] = []

    def cursor(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *_): ...

    def execute(self, sql, *_):
        self.sql.append(" ".join(sql.split()))

    command = execute

    def commit(self): ...
    def close(self): ...


def create_table_sql(seeder_class, table: str) -> list[str]:
    seeder = seeder_class.__new__(seeder_class)
    seeder._table_name = table
    seeder._conn = seeder._client = RecordingConnection()
    seeder._create_events_table()
    return seeder._conn.sql


@pytest.mark.parametrize("seeder_class", WAREHOUSE_SEEDERS)
def test_warehouse_seeders_leave_a_foreign_table_alone(seeder_class):
    sql = create_table_sql(seeder_class, "events")
    assert "DROP TABLE IF EXISTS events" not in sql
    assert any(s.startswith("CREATE TABLE events") for s in sql)


@pytest.mark.parametrize("seeder_class", WAREHOUSE_SEEDERS)
def test_warehouse_seeders_replace_their_own_table(seeder_class):
    sql = create_table_sql(seeder_class, "stratifio_demo")
    assert sql[0] == "DROP TABLE IF EXISTS stratifio_demo"


def run_seed(tmp_path, backend: str, database, *args) -> subprocess.CompletedProcess:
    config = tmp_path / "connections.yaml"
    creds = {"file_path": str(database)}
    backends = {backend: {"enabled": True, "credentials": creds}}
    config.write_text(json.dumps({"backends": backends}))  # JSON is valid YAML
    return subprocess.run(
        [sys.executable, "-m", "services.event_simulator.cli", *args],
        env={
            **os.environ,
            "STRATIFIO_CONNECTIONS_FILE": str(config),
            "STRATIFIO_PRODUCT_DB_URL": f"sqlite+aiosqlite:///{tmp_path}/product.db",
            "SEED_USERS": "20",
            "SEED_DAYS": "3",
        },
        capture_output=True,
        text=True,
        check=False,
    )


def test_seed_fills_its_own_table_next_to_the_users(tmp_path):
    database = tmp_path / "w.duckdb"
    with duckdb.connect(str(database)) as conn:
        conn.execute("CREATE TABLE events AS SELECT 'mine' AS user_id")

    result = run_seed(tmp_path, "duckdb", database)

    assert result.returncode == 0, result.stdout + result.stderr
    with duckdb.connect(str(database)) as conn:
        assert conn.execute("SELECT * FROM events").fetchall() == [("mine",)]
        seeded = "SELECT count(*) > 0 FROM stratifio_ecommerce_steady"
        assert conn.execute(seeded).fetchone() == (True,)


def test_axis_flags_change_the_data(tmp_path):
    database = tmp_path / "w.sqlite"
    run_seed(tmp_path, "sqlite", database, "--seed", "1")
    run_seed(tmp_path, "sqlite", database, "--seed", "1", "--stickiness", "one_shot")

    count = "SELECT count(*) FROM stratifio_ecommerce_steady{}_seed1"
    conn = sqlite3.connect(database)
    default = conn.execute(count.format("")).fetchone()
    one_shot = conn.execute(count.format("_stickiness_one_shot")).fetchone()
    assert one_shot < default


def test_seed_reports_failure_through_its_exit_code(tmp_path):
    a_directory = tmp_path
    result = run_seed(tmp_path, "duckdb", a_directory)
    assert result.returncode == 1
    assert "duckdb" in result.stderr

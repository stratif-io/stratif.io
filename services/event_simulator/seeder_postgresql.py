"""PostgreSQL seeder — writes analytics events to a PostgreSQL database.

Usage:
    uv run seed-postgres

Connection config is read from connections.yaml at the project root.
Seeding parameters (users, days) are read from seeders/.env or environment variables.
"""

from __future__ import annotations

import json

import psycopg2
import psycopg2.extensions
import psycopg2.extras
import structlog

from services.event_simulator.connections_config import (
    get_postgresql_credentials,
    load_connections_yaml,
)
from services.event_simulator.seeder import BaseSeeder, SeedConfig

log = structlog.get_logger(__name__)


class PostgreSQLSeeder(BaseSeeder):
    """Writes seeded events to a PostgreSQL database."""

    def __init__(self) -> None:
        config = SeedConfig()
        super().__init__(config=config)
        self._pg_creds = get_postgresql_credentials(load_connections_yaml())
        self._table_name: str = self._pg_creds["table_name"]
        self._conn: psycopg2.extensions.connection | None = None

    # ------------------------------------------------------------------
    # Dialect implementation
    # ------------------------------------------------------------------

    def _create_events_table(self) -> None:
        assert self._conn is not None, "_conn not initialized — call seed() first"
        cur = self._conn.cursor()
        try:
            self._drop_own_table(cur.execute)
            cur.execute(f"""
                CREATE TABLE {self._table_name} (
                    user_id     TEXT        NOT NULL,
                    event_name  TEXT        NOT NULL,
                    timestamp   TIMESTAMPTZ NOT NULL,
                    properties  JSONB       NOT NULL,
                    server      TEXT        NOT NULL,
                    traits      JSONB       NOT NULL,
                    context     JSONB       NOT NULL
                )
            """)
            cur.execute(
                f"CREATE INDEX IF NOT EXISTS idx_{self._table_name}_user_ts "
                f"ON {self._table_name} (user_id, timestamp)"
            )
        finally:
            cur.close()
        self._conn.commit()

    def _insert_events(self, events: list[tuple]) -> None:
        assert self._conn is not None, "_conn not initialized — call seed() first"
        if not events:
            return
        rows = [
            (
                e[0],
                e[1],
                e[2],
                json.dumps(e[3]),
                e[4],
                json.dumps(e[5]),
                json.dumps(e[6]),
            )
            for e in events
        ]
        cur = self._conn.cursor()
        try:
            psycopg2.extras.execute_batch(
                cur,
                f"INSERT INTO {self._table_name} (user_id, event_name, timestamp, properties, server, traits, context) "
                "VALUES (%s, %s, %s, %s::jsonb, %s, %s::jsonb, %s::jsonb)",
                rows,
                page_size=1000,
            )
        finally:
            cur.close()
        self._conn.commit()

    def seed(self) -> dict[str, int]:
        creds = self._pg_creds
        log.info(
            "seeding_start",
            users=self.config.seed_users,
            days=self.config.seed_days,
            host=creds.get("host"),
            database=creds.get("database"),
        )

        self._conn = psycopg2.connect(
            host=creds["host"],
            port=creds.get("port", 5432),
            dbname=creds["database"],
            user=creds["user"],
            password=creds["password"],
        )
        try:
            self._create_events_table()
            stats = self._run_engine_loop()
        finally:
            self._conn.close()

        log.info("seeding_complete", **stats)
        return stats


def main() -> None:
    seeder = PostgreSQLSeeder()
    stats = seeder.seed()
    print(
        f"\nDone — {stats['total_events']:,} events, {stats['total_users']:,} users "
        f"({stats['completed_purchases']:,} purchases)"
    )


if __name__ == "__main__":
    main()

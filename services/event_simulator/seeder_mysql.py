"""MySQL seeder — writes analytics events to a MySQL or MariaDB database.

Usage:
    uv run seed --only mysql

Connection config is read from connections.yaml at the project root.
Seeding parameters (users, days) are read from environment variables.
"""

from __future__ import annotations

import json

import pymysql
import structlog

from services.event_simulator.connections_config import (
    get_mysql_credentials,
    load_connections_yaml,
)
from services.event_simulator.seeder import BaseSeeder, SeedConfig

log = structlog.get_logger(__name__)


class MySQLSeeder(BaseSeeder):
    """Writes seeded events to a MySQL or MariaDB database."""

    def __init__(self) -> None:
        config = SeedConfig()
        super().__init__(config=config)
        self._mysql_creds = get_mysql_credentials(load_connections_yaml())
        self._table_name: str = self._mysql_creds["table_name"]
        self._conn: pymysql.Connection | None = None

    # ------------------------------------------------------------------
    # Dialect implementation
    # ------------------------------------------------------------------

    def _create_events_table(self) -> None:
        assert self._conn is not None, "_conn not initialized — call seed() first"
        with self._conn.cursor() as cur:
            self._drop_own_table(cur.execute)
            cur.execute(f"""
                CREATE TABLE {self._table_name} (
                    user_id     VARCHAR(255) NOT NULL,
                    event_name  VARCHAR(255) NOT NULL,
                    timestamp   DATETIME(6)  NOT NULL,
                    properties  JSON         NOT NULL,
                    server      VARCHAR(255) NOT NULL,
                    traits      JSON         NOT NULL,
                    context     JSON         NOT NULL,
                    INDEX (user_id, timestamp),
                    INDEX (timestamp)
                )
            """)

    def _insert_events(self, events: list[tuple]) -> None:
        assert self._conn is not None, "_conn not initialized — call seed() first"
        rows = [
            (
                user_id,
                event_name,
                timestamp,
                json.dumps(properties),
                server,
                json.dumps(traits),
                json.dumps(context),
            )
            for user_id, event_name, timestamp, properties, server, traits, context in events
        ]
        with self._conn.cursor() as cur:
            cur.executemany(
                f"INSERT INTO {self._table_name} (user_id, event_name, timestamp, properties, server, traits, context) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s)",
                rows,
            )
        self._conn.commit()

    def seed(self) -> dict[str, int]:
        creds = self._mysql_creds
        log.info(
            "seeding_start",
            users=self.config.seed_users,
            days=self.config.seed_days,
            host=creds.get("host"),
            database=creds.get("database"),
        )

        self._conn = pymysql.connect(
            host=creds["host"],
            port=creds.get("port", 3306),
            database=creds["database"],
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
    seeder = MySQLSeeder()
    stats = seeder.seed()
    print(
        f"\nDone — {stats['total_events']:,} events, {stats['total_users']:,} users "
        f"({stats['completed_purchases']:,} purchases)"
    )


if __name__ == "__main__":
    main()

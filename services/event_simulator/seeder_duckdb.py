"""DuckDB seeder — writes analytics events to a DuckDB file.

Usage:
    uv run seed --only duckdb

Connection config is read from connections.yaml at the project root.
Seeding parameters (users, days) are read from environment variables.
"""

import json
from pathlib import Path

import duckdb
import pandas as pd
import structlog

from services.event_simulator.connections_config import (
    DEFAULT_TABLE,
    get_duckdb_credentials,
    load_connections_yaml,
)
from services.event_simulator.seeder import BaseSeeder, SeedConfig

log = structlog.get_logger(__name__)


class DuckDBSeeder(BaseSeeder):
    """Writes seeded events to a DuckDB database file."""

    _db_path: str

    def __init__(
        self,
        config: SeedConfig | None = None,
        *,
        db_path: str | None = None,
        table_name: str = DEFAULT_TABLE,
    ):
        """Without ``db_path``, the target comes from connections.yaml."""
        super().__init__(config=config or SeedConfig())
        if db_path is None:
            creds = get_duckdb_credentials(load_connections_yaml())
            db_path, table_name = creds["file_path"], creds["table_name"]
        self._db_path = str(db_path)
        self._table_name = table_name
        self._conn: duckdb.DuckDBPyConnection

    # ------------------------------------------------------------------
    # Dialect implementation
    # ------------------------------------------------------------------

    def _create_events_table(self) -> None:
        self._drop_own_table(self._conn.execute)
        self._conn.execute(f"""
            CREATE TABLE {self._table_name} (
                user_id     VARCHAR,
                event_name  VARCHAR,
                timestamp   TIMESTAMP,
                properties  JSON,
                server      VARCHAR,
                traits      JSON,
                context     JSON
            )
        """)

    def _insert_events(self, events: list[tuple]) -> None:
        if not events:
            return

        df = pd.DataFrame(  # noqa: F841
            {
                "user_id": [e[0] for e in events],
                "event_name": [e[1] for e in events],
                # In UTC: DuckDB would write the time of this computer.
                "timestamp": [e[2].replace(tzinfo=None) for e in events],
                "properties": [json.dumps(e[3]) for e in events],
                "server": [e[4] for e in events],
                "traits": [json.dumps(e[5]) for e in events],
                "context": [json.dumps(e[6]) for e in events],
            }
        )

        self._conn.execute(
            f"INSERT INTO {self._table_name} "
            "SELECT user_id, event_name, timestamp, properties::JSON, server, "
            "traits::JSON, context::JSON FROM df"
        )

    def seed(self) -> dict[str, int]:
        out = Path(self._db_path)
        out.parent.mkdir(parents=True, exist_ok=True)

        n = self.config.seed_users
        log.info("seeding_start", users=n, days=self.config.seed_days, db=str(out))

        self._conn = duckdb.connect(str(out))
        try:
            self._create_events_table()
            stats = self._run_engine_loop()
        finally:
            self._conn.close()

        log.info("seeding_complete", **stats)
        return stats


def main() -> None:
    seeder = DuckDBSeeder()
    stats = seeder.seed()
    print(f"\nDone — {stats['total_events']:,} events, {stats['total_users']:,} users")


if __name__ == "__main__":
    main()

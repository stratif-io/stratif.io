"""Databricks seeder — writes analytics events to a Databricks SQL warehouse.

Usage:
    uv run seed --only databricks

Connection config is read from connections.yaml at the project root.
Seeding parameters (users, days) are read from environment variables.

Fast path (recommended): set staging_volume in connections.yaml under the databricks
credentials block. The seeder will write a Parquet file locally, PUT it to the UC
volume, and load it with COPY INTO — orders of magnitude faster than parameterized INSERTs.

Fallback: without staging_volume the seeder sends the events in the parameter of an
INSERT, 1,000 at a time.
"""

from __future__ import annotations

import itertools
import json
import tempfile
from pathlib import Path
from typing import Any

import structlog
from databricks import sql

from services.event_simulator.connections_config import (
    get_databricks_credentials,
    load_connections_yaml,
)
from services.event_simulator.seeder import BaseSeeder, SeedConfig

log = structlog.get_logger(__name__)

_COLUMNS = {
    "user_id": "STRING",
    "event_name": "STRING",
    "timestamp": "TIMESTAMP",
    "properties": "MAP<STRING, STRING>",
    "server": "STRING",
    "traits": "STRUCT<first_name: STRING, last_name: STRING, phone: STRING, "
    "email: STRING, date_of_birth: STRING>",
    "context": "STRUCT<country: STRING, city: STRING, timezone: STRING, "
    "device_type: STRING, browser: STRING, os: STRING, screen_resolution: STRING, "
    "referrer: STRING>",
}
_EVENT = ", ".join(f"{name}: {kind}" for name, kind in _COLUMNS.items())


class DatabricksSeeder(BaseSeeder):
    """Writes seeded events to a Databricks SQL warehouse."""

    def __init__(
        self, config: SeedConfig | None = None, *, overwrite_schema: bool = True
    ) -> None:
        super().__init__(config=config or SeedConfig())
        self._db_creds = get_databricks_credentials(load_connections_yaml())
        self._table_name: str = self._db_creds["table_name"]
        self._conn: Any = None
        self._overwrite_schema = overwrite_schema

    # ------------------------------------------------------------------
    # Dialect implementation
    # ------------------------------------------------------------------

    def _create_events_table(self) -> None:
        assert self._conn is not None, "_conn not initialized — call seed() first"
        with self._conn.cursor() as cur:
            self._drop_own_table(cur.execute)
            columns = ", ".join(
                f"{name} {kind} NOT NULL" for name, kind in _COLUMNS.items()
            )
            cur.execute(f"CREATE TABLE {self._table_name} ({columns}) USING DELTA")

    # ------------------------------------------------------------------
    # Fast path: Parquet + PUT + COPY INTO (requires staging_volume)
    # ------------------------------------------------------------------

    def _bulk_load_parquet(self, events: list[tuple]) -> None:
        """Write events to a local Parquet file, stage it to a UC Volume, and
        load it into the events table with COPY INTO."""
        import pandas as pd

        creds = self._db_creds
        catalog = creds["catalog"]
        schema = creds["schema"]
        volume = creds["staging_volume"]
        volume_path = f"/Volumes/{catalog}/{schema}/{volume}"
        remote_file = f"{volume_path}/seed_events.parquet"

        rows = []
        for e in events:
            traits: dict = e[5]
            ctx: dict = e[6]
            rows.append(
                {
                    "user_id": e[0],
                    "event_name": e[1],
                    "timestamp": pd.Timestamp(e[2]),
                    "properties_json": json.dumps(
                        {str(k): str(v) for k, v in e[3].items()}
                    ),
                    "server": e[4],
                    "first_name": traits.get("first_name", ""),
                    "last_name": traits.get("last_name", ""),
                    "phone": traits.get("phone", ""),
                    "email": traits.get("email", ""),
                    "date_of_birth": traits.get("date_of_birth", ""),
                    "country": ctx.get("country", ""),
                    "city": ctx.get("city", ""),
                    "timezone": ctx.get("timezone", ""),
                    "device_type": ctx.get("device_type", ""),
                    "browser": ctx.get("browser", ""),
                    "os": ctx.get("os", ""),
                    "screen_resolution": ctx.get("screen_resolution", ""),
                    "referrer": ctx.get("referrer", ""),
                }
            )

        df = pd.DataFrame(rows)
        # Databricks COPY INTO rejects nanosecond timestamps (Parquet INT64 NANOS).
        # Cast to microseconds, which maps to INT64 MICROS and is always accepted.
        moments = pd.to_datetime(df["timestamp"], utc=True)
        df["timestamp"] = moments.astype("datetime64[us, UTC]")

        with tempfile.NamedTemporaryFile(suffix=".parquet", delete=False) as tmp:
            local_file = tmp.name

        try:
            df.to_parquet(local_file, index=False)
            log.info("parquet_written", path=local_file, rows=len(rows))

            with self._conn.cursor() as cur:
                cur.execute(f"PUT '{local_file}' INTO '{remote_file}' OVERWRITE")
                log.info("parquet_staged", remote=remote_file)
                cur.execute(f"""
                    COPY INTO {self._table_name}
                    FROM (
                        SELECT
                            user_id,
                            event_name,
                            timestamp::TIMESTAMP AS timestamp,
                            from_json(properties_json, 'map<string,string>') AS properties,
                            server,
                            named_struct(
                                'first_name', first_name,
                                'last_name',  last_name,
                                'phone',      phone,
                                'email',      email,
                                'date_of_birth', date_of_birth
                            ) AS traits,
                            named_struct(
                                'country',           country,
                                'city',              city,
                                'timezone',          timezone,
                                'device_type',       device_type,
                                'browser',           browser,
                                'os',                os,
                                'screen_resolution', screen_resolution,
                                'referrer',          referrer
                            ) AS context
                        FROM '{remote_file}'
                    )
                    FILEFORMAT = PARQUET
                """)
                log.info("copy_into_complete", rows=len(rows))
                cur.execute(f"REMOVE '{remote_file}'")
        finally:
            Path(local_file).unlink(missing_ok=True)

    # ------------------------------------------------------------------
    # Fallback path: INSERT, with a batch of events in one parameter
    # ------------------------------------------------------------------

    def _insert_events(self, events: list[tuple]) -> None:
        """A query has at most 255 parameters: a JSON holds many events in one.

        https://github.com/databricks/databricks-sql-python/blob/main/docs/parameters.md
        """
        assert self._conn is not None, "_conn not initialized — call seed() first"
        for batch in itertools.batched(events, 1000):
            rows = [dict(zip(_COLUMNS, event, strict=True)) for event in batch]
            for row in rows:
                row["properties"] = {k: str(v) for k, v in row["properties"].items()}
                # Three decimals at most, or from_json gives null.
                row["timestamp"] = row["timestamp"].isoformat(timespec="milliseconds")
            with self._conn.cursor() as cur:
                cur.execute(
                    f"INSERT INTO {self._table_name} SELECT * FROM "
                    f"inline(from_json(?, 'events ARRAY<STRUCT<{_EVENT}>>').events)",
                    [json.dumps({"events": rows})],
                )

    # ------------------------------------------------------------------
    # Seed orchestration
    # ------------------------------------------------------------------

    def seed(self) -> dict[str, int]:
        creds = self._db_creds
        staging_volume = creds.get("staging_volume")
        # Accept both the YAML-standard keys (host/token — matches the backend's
        # Pydantic model) and the legacy seeder keys (server_hostname/access_token).
        host = creds.get("host") or creds.get("server_hostname")
        token = creds.get("token") or creds.get("access_token")
        if not host or not token:
            raise KeyError(
                "Databricks credentials must include 'host' and 'token' "
                "(or legacy 'server_hostname' / 'access_token')."
            )
        log.info(
            "seeding_start",
            users=self.config.seed_users,
            days=self.config.seed_days,
            host=host,
            mode="parquet" if staging_volume else "insert",
        )

        cfg = self._prepare_engine_cfg()

        connect_kwargs: dict[str, Any] = {
            "server_hostname": host,
            "http_path": creds["http_path"],
            "access_token": token,
            # Where the app looks for the table, and the days that it counts.
            "catalog": creds.get("catalog") or None,
            "schema": creds.get("schema") or None,
            "session_configuration": {"TIMEZONE": "UTC"},
        }
        if staging_volume:
            connect_kwargs["staging_allowed_local_path"] = tempfile.gettempdir()

        total_events = 0
        user_ids: set[str] = set()
        purchase_users: set[str] = set()

        def _count(batch: list[tuple]) -> None:
            nonlocal total_events
            total_events += len(batch)
            for ev in batch:
                user_ids.add(ev[0])
                if ev[1] in BaseSeeder._CONVERSION_EVENTS:
                    purchase_users.add(ev[0])

        with sql.connect(**connect_kwargs) as self._conn:
            if self._overwrite_schema:
                self._create_events_table()

            if staging_volume:
                all_events: list[tuple] = []
                for batch in self.events_via_engine(cfg):
                    all_events.extend(batch)
                    _count(batch)
                self._bulk_load_parquet(all_events)
            else:
                for batch in self.events_via_engine(cfg):
                    self._insert_events(batch)
                    _count(batch)

        stats = {
            "total_events": total_events,
            "total_users": len(user_ids),
            "new_users": len(user_ids),
            "returning_users": 0,
            "power_users": 0,
            "browser_only": 0,
            "completed_purchases": len(purchase_users),
        }
        log.info("seeding_complete", **stats)
        return stats


def main() -> None:
    seeder = DatabricksSeeder()
    stats = seeder.seed()
    print(
        f"\nDone — {stats['total_events']:,} events, {stats['total_users']:,} users "
        f"({stats['completed_purchases']:,} purchases)"
    )


if __name__ == "__main__":
    main()

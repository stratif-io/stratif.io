"""The sample dataset shipped with every install.

Events are stored once, in ``events_seed``. Readers use the ``events`` view,
which slides them forward by whole weeks (a Monday stays a Monday) and hides
whatever has not happened yet. The data therefore always ends "now": nothing to
refresh, no background job to watch.
"""

from __future__ import annotations

import asyncio
import os
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import duckdb
from sqlalchemy import select

from services.analytics.product_db.database import (
    close_product_db,
    get_session_factory,
    init_product_db,
)
from services.analytics.product_db.models import (
    Connection,
    ConnectionCustomProperty,
    ConnectionFilterConfig,
    ConnectionFilterField,
    ConnectionSchemaConfig,
)
from services.analytics.services.crypto import encrypt_credentials
from services.event_simulator.seeder import SeedConfig
from services.event_simulator.seeder_duckdb import DuckDBSeeder

RAW_TABLE = "events_seed"
WEEK = timedelta(days=7)
USERS = 40_000
DAYS = 90

PROPERTIES = ["country", "city", "device_type", "browser", "os", "referrer"]
FILTERS = [("country", "Country", "globe"), ("city", "City", "map-pin")]


def rolling_view(
    conn: duckdb.DuckDBPyConnection, now: str = "current_localtimestamp()"
) -> str:
    """SQL of the ``events`` view, ending at ``now`` (a SQL expression)."""
    query = f"SELECT max(timestamp)::DATE - 1 FROM {RAW_TABLE}"
    (last_full_day,) = conn.execute(query).fetchone() or (None,)
    late = f"date_diff('day', DATE '{last_full_day}', CAST({now} AS DATE))"
    weeks = f"greatest(0, ceil({late} / 7.0))"
    return f"""
        CREATE OR REPLACE VIEW events AS
        SELECT {RAW_TABLE}.* REPLACE (timestamp + shift AS timestamp)
        FROM {RAW_TABLE}, (SELECT to_days(CAST(7 * {weeks} AS INTEGER)) AS shift)
        WHERE timestamp + shift <= {now}
    """


def build(path: Path, users: int, days: int) -> None:
    """Create the sample at ``path``, unless a file is already there.

    It is built next to ``path`` and moved into place at the end, so an
    interrupted seed never leaves a half-filled sample behind.
    """
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"{path.name}.partial")
    partial.unlink(missing_ok=True)

    # One more week than asked: it is the week the view reveals day after day.
    config = SeedConfig(seed_users=users, seed_days=days + WEEK.days)
    DuckDBSeeder(config, db_path=str(partial), table_name=RAW_TABLE).seed()
    with duckdb.connect(str(partial)) as conn:
        # Seeds end yesterday in UTC, and the view yesterday on this computer.
        late = date.today() - datetime.now(UTC).date()
        conn.execute(f"UPDATE {RAW_TABLE} SET timestamp = timestamp + ?", [WEEK + late])
        conn.execute(rolling_view(conn))
    os.replace(partial, path)


def ensure_sample(path: Path, users: int = USERS, days: int = DAYS) -> None:
    """On the very first start, offer something to look at.

    Later starts change nothing: deleting the sample, or its connection, is final.
    """
    if path.exists() or asyncio.run(_has_connections()):
        return
    print("First start: preparing sample data (about 10 seconds)...", flush=True)
    build(path, users, days)
    asyncio.run(_connect(path.resolve()))


async def _has_connections() -> bool:
    await init_product_db()
    try:
        async with get_session_factory()() as session:
            return await session.scalar(select(Connection.id).limit(1)) is not None
    finally:
        await close_product_db()


async def _connect(path: Path) -> None:
    now = datetime.now(UTC).replace(tzinfo=None)
    connection = Connection(
        id=str(uuid.uuid4()),
        name="Sample DuckDB",
        db_type="duckdb",
        credentials_encrypted=encrypt_credentials({"file_path": str(path)}),
        created_at=now,
        updated_at=now,
    )
    properties = {
        name: ConnectionCustomProperty(
            id=str(uuid.uuid4()),
            name=name,
            path=f"context.{name}",
            type="string",
            sort_order=order,
        )
        for order, name in enumerate(PROPERTIES)
    }
    connection.schema_config = ConnectionSchemaConfig(
        id=str(uuid.uuid4()),
        updated_at=now,
        custom_properties=list(properties.values()),
    )
    connection.filter_config = ConnectionFilterConfig(
        id=str(uuid.uuid4()),
        updated_at=now,
        filter_fields=[
            ConnectionFilterField(
                id=str(uuid.uuid4()),
                ref=properties[name].id,
                field="",
                label=label,
                icon=icon,
                sort_order=order,
            )
            for order, (name, label, icon) in enumerate(FILTERS)
        ],
    )
    try:
        async with get_session_factory()() as session:
            session.add(connection)
            await session.commit()
    finally:
        await close_product_db()

"""The sample dataset shipped with every install.

Events are stored once, in ``events_seed``. Readers use the ``events`` view,
which slides them forward by whole weeks (a Monday stays a Monday) and hides
whatever has not happened yet. The data therefore always ends "now": nothing to
refresh, no background job to watch.
"""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from datetime import UTC, datetime, timedelta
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
USERS = 5_000
DAYS = 90

PROPERTIES = ["country", "city", "device_type", "browser", "os", "referrer"]
FILTERS = [("country", "Country", "globe"), ("device_type", "Device", "monitor")]


def rolling_view(
    conn: duckdb.DuckDBPyConnection, now: str = "current_localtimestamp()"
) -> str:
    """SQL of the ``events`` view, ending at ``now`` (a SQL expression).

    DuckDB knows how many weeks to add before it reads anything. The first days, there
    is none: a question reads the table itself, without the days that it leaves out.
    """
    query = f"SELECT max(timestamp)::DATE - 1 FROM {RAW_TABLE}"
    (last_full_day,) = conn.execute(query).fetchone() or (None,)
    late = f"date_diff('day', DATE '{last_full_day}', CAST({now} AS DATE))"
    weeks = f"greatest(0, ceil({late} / 7.0))"
    shift = f"to_days(CAST(7 * {weeks} AS INTEGER))"
    moved = f"CASE WHEN {weeks} = 0 THEN timestamp ELSE timestamp + {shift} END"
    return f"""
        CREATE OR REPLACE VIEW events AS
        SELECT * REPLACE ({moved} AS timestamp)
        FROM {RAW_TABLE}
        WHERE timestamp <= {now} - {shift}
    """


def build(path: Path, users: int, days: int) -> None:
    """Create the sample at ``path``, unless a file is already there.

    It is built next to ``path`` and moved into place at the end, so an
    interrupted seed never leaves a half-filled sample behind.
    """
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    seeded, partial = (
        path.with_name(f"{path.name}.{step}") for step in ("seeded", "partial")
    )
    for half in (seeded, partial):
        half.unlink(missing_ok=True)

    # One more week than asked: it is the week the view reveals day after day.
    config = SeedConfig(seed_users=users, seed_days=days + WEEK.days)
    DuckDBSeeder(config, db_path=str(seeded), table_name=RAW_TABLE).seed()
    with duckdb.connect(str(partial)) as conn:
        conn.execute(_with_columns(seeded), [WEEK])
        conn.execute(rolling_view(conn))
    seeded.unlink()
    os.replace(partial, path)


def _with_columns(seeded: Path) -> str:
    """SQL of the events, with each property in a column of its own.

    In a JSON, reading it would take most of the time of every question.
    """
    file = str(seeded).replace("'", "''")
    columns = ", ".join(f"context ->> '$.{name}' AS {name}" for name in PROPERTIES)
    others = json.dumps(dict.fromkeys(PROPERTIES))  # null: without them
    return f"""
        ATTACH '{file}' AS seeded (READ_ONLY);
        CREATE TABLE {RAW_TABLE} AS
        SELECT
            user_id, event_name, timestamp + ? AS timestamp, {columns},
            properties, server, traits,
            json_merge_patch(context, '{others}') AS context
        FROM seeded.{RAW_TABLE}
    """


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
            path=name,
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

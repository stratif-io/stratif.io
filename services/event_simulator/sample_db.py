"""The sample dataset shipped with every install.

Events are stored once, in ``events_seed``. Readers use the ``events`` view,
which slides them forward by whole weeks (a Monday stays a Monday) and hides
whatever has not happened yet. The data therefore always ends "now": nothing to
refresh, no background job to watch.

Usage:
    uv run sample-db --path data/sample.duckdb
"""

from __future__ import annotations

import argparse
import os
from datetime import timedelta
from pathlib import Path

import duckdb

from services.event_simulator.seeder import SeedConfig
from services.event_simulator.seeder_duckdb import DuckDBSeeder

RAW_TABLE = "events_seed"
WEEK = timedelta(days=7)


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


def build(path: Path, users: int = 5_000, days: int = 90) -> None:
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
        conn.execute(f"UPDATE {RAW_TABLE} SET timestamp = timestamp + ?", [WEEK])
        conn.execute(rolling_view(conn))
    os.replace(partial, path)


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    parser.add_argument("--path", type=Path, required=True)
    parser.add_argument("--users", type=int, default=5_000)
    parser.add_argument("--days", type=int, default=90)
    args = parser.parse_args()

    build(args.path, users=args.users, days=args.days)

    from services.event_simulator.bootstrap_connection import bootstrap

    bootstrap(str(args.path.resolve()))


if __name__ == "__main__":
    main()

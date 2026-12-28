"""Shared loader for connections.yaml — single source of truth for DB credentials."""

from __future__ import annotations

import os
from pathlib import Path

import yaml

_DEFAULT_PATH = Path(__file__).parent.parent.parent / "connections.yaml"

# Tables with this prefix belong to the seeder, which may replace them freely.
# Any other table is the user's: the seeder never drops it.
OWNED_PREFIX = "stratifio_"
DEFAULT_TABLE = f"{OWNED_PREFIX}events"


def apply_seed_overrides(backend: str, creds: dict) -> dict:
    """Rewrite ``creds`` with seed-time overrides from env vars.

    - ``STRATIFIO_SEED_TABLE_NAME`` → sets ``table_name``, overriding any
      value declared in connections.yaml. Without either, the seeder's own
      ``stratifio_events`` is used.

    Returns a shallow-copied dict; the input is not mutated.
    """
    result = {"table_name": DEFAULT_TABLE, **creds}
    if table := os.environ.get("STRATIFIO_SEED_TABLE_NAME"):
        result["table_name"] = table
    return result


def load_connections_yaml(path: Path | None = None) -> dict:
    """Parse connections.yaml and return the full config dict.

    Args:
        path: Path to connections.yaml. Defaults to $STRATIFIO_CONNECTIONS_FILE,
            then <project_root>/connections.yaml.

    Raises:
        FileNotFoundError: if the file does not exist.
    """
    resolved = Path(
        path or os.environ.get("STRATIFIO_CONNECTIONS_FILE") or _DEFAULT_PATH
    )
    if not resolved.exists():
        raise FileNotFoundError(
            f"connections.yaml not found at {resolved}. "
            "Ensure the file exists at the project root."
        )
    with resolved.open() as f:
        return yaml.safe_load(f)


def get_duckdb_credentials(cfg: dict) -> dict:
    """Return credentials dict for the DuckDB backend."""
    return _get_credentials(cfg, "duckdb")


def get_sqlite_credentials(cfg: dict) -> dict:
    """Return credentials dict for the SQLite backend."""
    return _get_credentials(cfg, "sqlite")


def get_postgresql_credentials(cfg: dict) -> dict:
    """Return credentials dict for the PostgreSQL backend."""
    return _get_credentials(cfg, "postgresql")


def get_mysql_credentials(cfg: dict) -> dict:
    """Return credentials dict for the MySQL backend, which MariaDB uses too."""
    return _get_credentials(cfg, "mysql")


def get_clickhouse_credentials(cfg: dict) -> dict:
    """Return credentials dict for the ClickHouse backend."""
    return _get_credentials(cfg, "clickhouse")


def get_snowflake_credentials(cfg: dict) -> dict:
    """Return credentials dict for the Snowflake backend."""
    return _get_credentials(cfg, "snowflake")


def get_databricks_credentials(cfg: dict) -> dict:
    """Return credentials dict for the Databricks backend."""
    return _get_credentials(cfg, "databricks")


def _get_credentials(cfg: dict, backend: str) -> dict:
    try:
        raw = cfg["backends"][backend]["credentials"]
    except KeyError as err:
        raise KeyError(
            f"Backend '{backend}' not found in connections.yaml. "
            f"Available backends: {list(cfg.get('backends', {}).keys())}"
        ) from err
    return apply_seed_overrides(backend, raw)

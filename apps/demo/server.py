"""The public demo: stratif.io itself, on sample data that nobody can change.

python server.py 10000 730    prepares two years of 10,000 users, once
uvicorn server:app            serves the demo
"""

import sys
from tempfile import gettempdir

import duckdb
from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.util import get_remote_address

from services.analytics.backends import _register
from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.config import settings

# Its own data, open to everybody, whatever the environment says. Said before the app is
# made: it says in its reference whether a program needs a key.
settings.encryption_key = ""
settings.product_db_url = f"sqlite+aiosqlite:///{settings.data_dir}/connections.db"
settings.auth_enabled = False

from services.analytics.main import app  # noqa: E402
from services.event_simulator.sample_db import ensure_sample  # noqa: E402


class SealedDuckDB(DuckDBBackend):
    """Visitors write SQL: it reaches the sample, not the server it runs on."""

    def open(self, credentials, read_only=True):
        config = {
            "enable_external_access": "false",
            "memory_limit": "1GB",
            "threads": "2",
            "preserve_insertion_order": "false",
            "temp_directory": f"{gettempdir()}/duckdb",
            "lock_configuration": "true",
        }
        path = credentials.resolved_path
        return duckdb.connect(path, read_only=True, config=config)


_register("duckdb", SealedDuckDB())

# One page sends dozens of requests, and an office shares one address.
app.state.limiter = Limiter(key_func=get_remote_address, enabled=False)


@app.middleware("http")
async def read_only(request: Request, call_next):
    """Say it clearly. What protects the sample: the server cannot write to it."""
    path = request.url.path
    asks = request.method in ("GET", "HEAD", "OPTIONS") or path.endswith("/test")
    if path.startswith("/api/connections") and not asks:
        return JSONResponse({"detail": "The demo is read-only"}, status_code=403)
    return await call_next(request)


if __name__ == "__main__":
    users, days = map(int, sys.argv[1:])
    ensure_sample(settings.data_dir / "sample.duckdb", users, days)

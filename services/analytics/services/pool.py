"""Long-lived connections to the warehouses, shared by every request."""

import contextlib
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

_POOL_TTL = 600


@dataclass
class _Entry:
    lock: threading.Lock = field(default_factory=threading.Lock)
    conn: Any = None
    opened_at: float = 0
    # What callers learnt from the connection and want to keep with it.
    meta: dict = field(default_factory=dict)
    error: Exception | None = None
    failed_at: float = 0


# The first part of a key is the id of the connection in the product database.
_pool: dict[tuple, _Entry] = {}


def _pool_get(key: tuple, factory: Callable[[], Any]) -> tuple[Any, dict]:
    """Return the connection and what callers keep with it, a dict to fill.

    While it opens, only the requests for the same warehouse wait. If it fails,
    they all get the error, instead of trying one after the other.
    """
    asked_at = time.monotonic()
    entry = _pool.setdefault(key, _Entry())
    with entry.lock:
        if entry.error and entry.failed_at > asked_at:
            raise entry.error
        # Not the monotonic clock: it stops while the computer sleeps.
        if entry.conn is not None and time.time() - entry.opened_at < _POOL_TTL:
            return entry.conn, entry.meta
        _close(entry.conn)
        entry.conn, entry.meta, entry.error = None, {}, None
        try:
            entry.conn = factory()
        except Exception as error:
            entry.error, entry.failed_at = error, time.monotonic()
            raise
        entry.opened_at = time.time()
        return entry.conn, entry.meta


def _pool_evict(key: tuple, dead: Any) -> None:
    """Drop a connection that died, unless another request has replaced it."""
    entry = _pool.get(key)
    if entry and entry.conn is dead:
        _pool.pop(key, None)
        _close(dead)


def _pool_forget(connection_id: str) -> None:
    """Drop what is open for a connection that was edited or deleted."""
    for key in list(_pool):
        if key[0] == connection_id and (entry := _pool.pop(key, None)):
            _close(entry.conn)


def _close(conn: Any) -> None:
    with contextlib.suppress(Exception):
        conn.close()

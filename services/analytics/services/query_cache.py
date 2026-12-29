"""The answers of the warehouse, kept in memory for a few minutes.

A page asks many questions at the same time, and some are the same: the warehouse finds
each one once.

Usage::

    rows = query_cache.once(connection_id, lambda: ask(query, params), query, params)

    # When a connection changes, forget what the former one answered:
    query_cache.invalidate(connection_id)

Each connection has its own answers.
"""

from __future__ import annotations

import hashlib
import json
import time
from collections.abc import Callable
from concurrent.futures import Future
from threading import Lock
from typing import Any

TTL_SECONDS: int = 5 * 60  # 5 minutes

# { connection_id: { digest: (value, expires_at_monotonic) } }
_store: dict[str, dict[str, tuple[Any, float]]] = {}
# The answers that are being found: { connection_id: { digest: answer } }
_awaited: dict[str, dict[str, Future]] = {}
_door = Lock()


def _digest(*parts: Any) -> str:
    raw = json.dumps(parts, default=str, sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()


def get(connection_id: str, *parts: Any) -> Any | None:
    """Return cached value or None if missing/expired."""
    bucket = _store.get(connection_id)
    if bucket is None:
        return None
    key = _digest(*parts)
    entry = bucket.get(key)
    if entry is None:
        return None
    value, exp = entry
    if time.monotonic() > exp:
        bucket.pop(key, None)
        return None
    return value


def set(connection_id: str, value: Any, *parts: Any, ttl: int = TTL_SECONDS) -> None:  # noqa: A001
    """Store value under (connection_id, *parts) with the given TTL in seconds.

    What has expired is forgotten here: nobody asks twice for a period that ends now.
    """
    now = time.monotonic()
    bucket = _store.setdefault(connection_id, {})
    for key, (_, exp) in list(bucket.items()):
        if now > exp:
            bucket.pop(key, None)
    bucket[_digest(*parts)] = (value, now + ttl)


def once[T](connection_id: str, find: Callable[[], T], *parts: Any) -> T:
    """The answer that is kept, or the one that ``find`` gives.

    Those who ask the same thing meanwhile wait for it.
    """
    key = _digest(*parts)
    with _door:
        if (kept := get(connection_id, *parts)) is not None:
            return kept
        awaited = _awaited.setdefault(connection_id, {})
        is_first = key not in awaited
        answer = awaited.setdefault(key, Future())
    if not is_first:
        return answer.result()

    try:
        found = find()
    except BaseException as error:
        answer.set_exception(error)
        raise
    else:
        # Not when the connection changed meanwhile: it answers something else now.
        with _door:
            if awaited is _awaited.get(connection_id):
                set(connection_id, found, *parts)
        answer.set_result(found)
        return found
    finally:
        awaited.pop(key)


def invalidate(connection_id: str) -> None:
    """Forget the answers of a connection: it is no longer the same one."""
    with _door:
        _store.pop(connection_id, None)
        _awaited.pop(connection_id, None)

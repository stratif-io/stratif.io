"""Connections are shared, and opened without holding up the other warehouses."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from services.analytics.services import pool

KEY = ("connection-1", "postgres")


@pytest.fixture(autouse=True)
def empty_pool(monkeypatch):
    monkeypatch.setattr(pool, "_pool", {})


@pytest.fixture()
def threads():
    with ThreadPoolExecutor() as executor:
        yield executor


def refuse():
    raise ConnectionError("no answer")


def test_everyone_shares_one_connection():
    pool._pool_get(KEY, lambda: "first")
    assert pool._pool_get(KEY, lambda: "second") == ("first", {})


def test_a_warehouse_that_does_not_answer_holds_up_no_other(threads):
    asked, answers = threading.Event(), threading.Event()
    threads.submit(pool._pool_get, KEY, lambda: asked.set() or answers.wait())
    asked.wait()
    other = threads.submit(pool._pool_get, ("other", "postgres"), lambda: "open")
    try:
        assert other.result(timeout=1) == ("open", {})
    finally:
        answers.set()


def test_a_failure_answers_everyone_who_was_waiting(threads):
    attempts, asked, fails = [], threading.Event(), threading.Event()

    def fail_slowly():
        attempts.append("one more")
        asked.set()
        fails.wait()
        refuse()

    requests = [threads.submit(pool._pool_get, KEY, fail_slowly) for _ in range(4)]
    asked.wait()
    time.sleep(0.1)  # the three others are now waiting for the first
    fails.set()
    errors = [str(request.exception()) for request in requests]
    assert (errors, attempts) == (["no answer"] * 4, ["one more"])


def test_the_next_request_tries_again():
    with pytest.raises(ConnectionError):
        pool._pool_get(KEY, refuse)
    assert pool._pool_get(KEY, lambda: "open") == ("open", {})


def test_a_connection_that_died_is_replaced_only_once():
    pool._pool_get(KEY, lambda: "dead")
    pool._pool_evict(KEY, "dead")
    pool._pool_get(KEY, lambda: "new")
    pool._pool_evict(KEY, "dead")  # another request had noticed too
    assert pool._pool_get(KEY, lambda: "newer") == ("new", {})


def test_a_connection_is_opened_again_after_the_computer_slept(monkeypatch):
    """The database closed it in the meantime."""
    pool._pool_get(KEY, lambda: "before")
    an_hour_later = time.time() + 3600
    monkeypatch.setattr(pool.time, "time", lambda: an_hour_later)
    assert pool._pool_get(KEY, lambda: "after") == ("after", {})


def test_a_connection_that_is_edited_or_deleted_is_forgotten():
    pool._pool_get(KEY, lambda: "old")
    pool._pool_forget("connection-1")
    assert pool._pool_get(KEY, lambda: "new") == ("new", {})

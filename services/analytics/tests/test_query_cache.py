"""Tests for the in-memory analytics query cache."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest

from services.analytics.services import query_cache


@pytest.fixture(autouse=True)
def clear_cache():
    """Ensure a clean cache before each test."""
    query_cache._store.clear()
    yield
    query_cache._store.clear()


class TestBasicGetSet:
    def test_miss_returns_none(self):
        assert query_cache.get("conn-1", "mc_metric", "total_events") is None

    def test_set_then_get_returns_value(self):
        query_cache.set("conn-1", {"current": 42}, "mc_metric", "total_events")
        result = query_cache.get("conn-1", "mc_metric", "total_events")
        assert result == {"current": 42}

    def test_different_connections_are_isolated(self):
        query_cache.set("conn-1", {"v": 1}, "mc_metric", "total_events")
        query_cache.set("conn-2", {"v": 2}, "mc_metric", "total_events")
        assert query_cache.get("conn-1", "mc_metric", "total_events") == {"v": 1}
        assert query_cache.get("conn-2", "mc_metric", "total_events") == {"v": 2}

    def test_different_params_are_isolated(self):
        query_cache.set("conn-1", {"v": 1}, "mc_metric", "total_events", "2024-01-01")
        query_cache.set("conn-1", {"v": 2}, "mc_metric", "total_events", "2024-02-01")
        assert query_cache.get("conn-1", "mc_metric", "total_events", "2024-01-01") == {
            "v": 1
        }
        assert query_cache.get("conn-1", "mc_metric", "total_events", "2024-02-01") == {
            "v": 2
        }


class TestTTL:
    def test_entry_expires_after_ttl(self):
        query_cache.set("conn-1", {"v": 99}, "mc_metric", "wau", ttl=0)
        # TTL=0 means already expired
        assert query_cache.get("conn-1", "mc_metric", "wau") is None

    def test_entry_valid_before_ttl(self):
        query_cache.set("conn-1", {"v": 7}, "mc_metric", "wau", ttl=60)
        assert query_cache.get("conn-1", "mc_metric", "wau") == {"v": 7}

    def test_what_has_expired_does_not_stay_in_memory(self):
        """A period that ends now is never asked twice: nobody would clean it."""
        query_cache.set("conn-1", {"v": 1}, "mc_metric", "T10:35:00", ttl=-1)
        query_cache.set("conn-1", {"v": 2}, "mc_metric", "T10:36:00")
        kept = [value for value, _ in query_cache._store["conn-1"].values()]
        assert kept == [{"v": 2}]


class TestInvalidate:
    def test_invalidate_clears_connection_entries(self):
        query_cache.set("conn-1", {"v": 1}, "mc_metric", "total_events")
        query_cache.set("conn-1", {"v": 2}, "mc_metric", "unique_users")
        query_cache.set("conn-2", {"v": 3}, "mc_metric", "total_events")

        query_cache.invalidate("conn-1")

        assert query_cache.get("conn-1", "mc_metric", "total_events") is None
        assert query_cache.get("conn-1", "mc_metric", "unique_users") is None
        # conn-2 unaffected
        assert query_cache.get("conn-2", "mc_metric", "total_events") == {"v": 3}

    def test_invalidate_nonexistent_connection_is_noop(self):
        # Should not raise
        query_cache.invalidate("does-not-exist")


class TestOnce:
    """A page asks several questions at the same time, and some are the same."""

    def test_those_who_ask_meanwhile_wait_for_the_answer(self):
        started, may_end, found = Event(), Event(), []

        def find() -> int:
            started.set()
            may_end.wait(timeout=5)
            found.append("again" if found else "once")
            return 42

        with ThreadPoolExecutor() as people:
            first = people.submit(query_cache.once, "conn-1", find, "visits")
            started.wait(timeout=5)
            others = [
                people.submit(query_cache.once, "conn-1", find, "visits")
                for _ in range(3)
            ]
            may_end.set()
            assert [one.result(timeout=5) for one in (first, *others)] == [42] * 4
        assert query_cache.once("conn-1", find, "visits") == 42
        assert found == ["once"]

    def test_another_question_does_not_wait(self):
        def find_what_another_one_finds() -> int:
            return query_cache.once("conn-1", lambda: 1, "people") + 1

        assert query_cache.once("conn-1", find_what_another_one_finds, "visits") == 2

    def test_an_error_is_not_kept(self):
        def fail() -> int:
            raise TimeoutError

        with pytest.raises(TimeoutError):
            query_cache.once("conn-1", fail, "visits")
        assert query_cache.once("conn-1", lambda: 42, "visits") == 42

    def test_an_answer_about_a_former_setup_is_not_kept(self):
        def find_while_it_changes() -> str:
            query_cache.invalidate("conn-1")
            return "before"

        assert query_cache.once("conn-1", find_while_it_changes, "visits") == "before"
        assert query_cache.once("conn-1", lambda: "after", "visits") == "after"

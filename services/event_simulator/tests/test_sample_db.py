"""The sample dataset: seeded once, in place only when complete, never stale."""

from datetime import datetime, timedelta
from pathlib import Path

import duckdb
import pytest

from services.event_simulator import sample_db

NOW = datetime(2026, 1, 15, 14, 30)


@pytest.fixture(scope="module")
def sample(tmp_path_factory):
    path = tmp_path_factory.mktemp("sample") / "sample.duckdb"
    sample_db.build(path, users=60, days=30)
    return path


def events_between(path, today: datetime, days: int) -> int:
    """Events a user sees when opening the dashboard on `today`."""
    with duckdb.connect(str(path)) as conn:
        conn.execute(sample_db.rolling_view(conn, now=f"TIMESTAMP '{today}'"))
        since = today - timedelta(days=days)
        query = "SELECT count(*) FROM events WHERE timestamp >= ?"
        rows = conn.execute(query, [since]).fetchall()
        conn.execute(sample_db.rolling_view(conn))
        return rows[0][0]


@pytest.mark.parametrize("age_in_days", [0, 1, 6, 7, 8, 400])
def test_last_week_always_has_data(sample, age_in_days):
    today = datetime.now() + timedelta(days=age_in_days)
    assert events_between(sample, today, days=7) > 0


def test_nothing_happens_in_the_future(sample):
    with duckdb.connect(str(sample), read_only=True) as conn:
        query = "SELECT max(timestamp) <= current_localtimestamp() FROM events"
        assert conn.execute(query).fetchone() == (True,)


def test_weekdays_are_preserved(sample):
    per_weekday = (
        "SELECT dayofweek(timestamp) FROM {} WHERE user_id = "
        "(SELECT min(user_id) FROM events) ORDER BY timestamp LIMIT 5"
    )
    with duckdb.connect(str(sample)) as conn:
        original = conn.execute(per_weekday.format("events_seed")).fetchall()
        later = "current_localtimestamp() + INTERVAL 50 DAY"
        conn.execute(sample_db.rolling_view(conn, now=later))
        shifted = conn.execute(per_weekday.format("events")).fetchall()
        conn.execute(sample_db.rolling_view(conn))
    assert shifted == original


def test_an_existing_file_is_left_alone(tmp_path):
    path = tmp_path / "sample.duckdb"
    path.write_text("the user's own file")
    sample_db.build(path, users=5, days=2)
    assert path.read_text() == "the user's own file"


def test_an_interrupted_seed_leaves_no_sample_behind(tmp_path, monkeypatch):
    def interrupted(seeder):
        Path(seeder._db_path).write_text("half a sample")
        raise KeyboardInterrupt

    monkeypatch.setattr(sample_db.DuckDBSeeder, "seed", interrupted)
    with pytest.raises(KeyboardInterrupt):
        sample_db.build(tmp_path / "sample.duckdb", users=5, days=2)
    assert not (tmp_path / "sample.duckdb").exists()

"""The sample dataset: seeded once, in place only when complete, never stale."""

import asyncio
import re
from datetime import datetime, timedelta
from pathlib import Path

import duckdb
import pytest
from sqlalchemy import delete, select

from services.analytics.config import settings
from services.analytics.product_db.database import (
    close_product_db,
    get_session_factory,
    reset_engine,
)
from services.analytics.product_db.models import Connection, ConnectionFilterField
from services.analytics.services.crypto import decrypt_credentials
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


def plan_of(question: str, path, now: str = "current_localtimestamp()") -> str:
    """What DuckDB does to answer, when the clock says ``now``."""
    with duckdb.connect(str(path)) as conn:
        conn.execute(sample_db.rolling_view(conn, now=now))
        rows = conn.execute(f"EXPLAIN (FORMAT JSON) {question}").fetchall()
        conn.execute(sample_db.rolling_view(conn))
        return rows[0][1]


@pytest.mark.parametrize("age_in_days", [0, 1, 6, 7, 8, 400])
def test_last_week_always_has_data(sample, age_in_days):
    today = datetime.now() + timedelta(days=age_in_days)
    assert events_between(sample, today, days=7) > 0


def test_the_sample_covers_the_days_asked_for(sample):
    """Presets carry their own dates (six years for the default one).

    A day more or less: it is seeded in UTC, and read on the clock of the machine.
    """
    with duckdb.connect(str(sample), read_only=True) as conn:
        query = "SELECT date_diff('day', min(timestamp), max(timestamp)) FROM events"
        [(days,)] = conn.execute(query).fetchall()
        assert days == pytest.approx(30, abs=1)


def test_nothing_happens_in_the_future(sample):
    with duckdb.connect(str(sample), read_only=True) as conn:
        query = "SELECT max(timestamp) <= current_localtimestamp() FROM events"
        assert conn.execute(query).fetchone() == (True,)


def test_weekdays_are_preserved(sample):
    """A quiet Sunday must not turn into a quiet Wednesday."""
    first_weekday = "SELECT dayofweek(min(timestamp)) FROM {}"
    with duckdb.connect(str(sample)) as conn:
        later = "current_localtimestamp() + INTERVAL 50 DAY"
        conn.execute(sample_db.rolling_view(conn, now=later))
        shifted = conn.execute(first_weekday.format("events")).fetchone()
        conn.execute(sample_db.rolling_view(conn))
        original = conn.execute(first_weekday.format("events_seed")).fetchone()
    assert shifted == original


@pytest.mark.parametrize("age_in_days", [0, 50])
def test_a_question_only_reads_the_events(sample, age_in_days):
    """No join to know their dates: it would cost more than the question."""
    now = f"current_localtimestamp() + INTERVAL {age_in_days} DAY"
    plan = plan_of("SELECT count(*) FROM events", sample, now)
    assert re.findall(r'"name": "(\w+(?:SCAN|JOIN))"', plan) == ["SEQ_SCAN"]


def test_while_it_is_fresh_a_question_skips_the_days_that_it_does_not_ask_for(sample):
    last_days = "timestamp >= current_localtimestamp() - INTERVAL 7 DAY"
    plan = plan_of(f"SELECT count(*) FROM events WHERE {last_days}", sample)
    assert '"Filters": "timestamp>=' in plan


def test_people_sleep_at_night(sample):
    """In one country, six hours are nearly empty, whatever the clock of the machine."""
    with duckdb.connect(str(sample), read_only=True) as conn:
        query = """
            SELECT hour(timestamp), count(*) FROM events_seed
            WHERE country = 'US' GROUP BY ALL
        """
        times = dict(conn.execute(query).fetchall())
    hours = sorted(times.get(hour, 0) for hour in range(24))
    assert sum(hours[:6]) < 0.2 * sum(hours[-6:])


def test_a_property_is_a_column(sample):
    """Every question would spend most of its time reading it in a JSON."""
    with duckdb.connect(str(sample), read_only=True) as conn:
        described = conn.execute("DESCRIBE events").fetchall()
        [(others,)] = conn.execute(
            "SELECT DISTINCT json_keys(context) FROM events"
        ).fetchall()
    types = {name: type for name, type, *_ in described if name in sample_db.PROPERTIES}
    assert types == dict.fromkeys(sample_db.PROPERTIES, "VARCHAR")
    assert others == ["timezone", "screen_resolution"]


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


def test_the_start_after_an_interrupted_seed_begins_again(tmp_path):
    for step in ("seeded", "partial"):
        (tmp_path / f"sample.duckdb.{step}").write_text("half a sample")
    sample_db.build(tmp_path / "sample.duckdb", users=5, days=2)
    assert [file.name for file in tmp_path.iterdir()] == ["sample.duckdb"]


@pytest.fixture
def first_start(tmp_path, monkeypatch):
    """An empty product database."""
    url = f"sqlite+aiosqlite:///{tmp_path}/dbs/product.db"
    monkeypatch.setattr(settings, "product_db_url", url)
    reset_engine()
    yield tmp_path / "sample.duckdb"
    reset_engine()


def connections() -> list[tuple]:
    async def query():
        async with get_session_factory()() as session:
            rows = (await session.execute(select(Connection))).scalars().all()
        await close_product_db()
        return [(c.name, decrypt_credentials(c.credentials_encrypted)) for c in rows]

    return asyncio.run(query())


def test_first_start_offers_the_sample(first_start):
    sample_db.ensure_sample(first_start, users=5, days=2)
    assert connections() == [("Sample DuckDB", {"file_path": str(first_start)})]


def test_a_question_about_the_sample_ends_with_the_country_and_the_device(first_start):
    sample_db.ensure_sample(first_start, users=5, days=2)
    assert asyncio.run(filters()) == ["Country", "Device"]


def test_later_starts_do_not_bring_the_sample_back(first_start):
    sample_db.ensure_sample(first_start, users=5, days=2)
    asyncio.run(delete_all_connections())

    sample_db.ensure_sample(first_start, users=5, days=2)

    assert connections() == []


def test_no_sample_next_to_the_users_own_connection(first_start):
    sample_db.ensure_sample(first_start, users=5, days=2)
    first_start.unlink()

    sample_db.ensure_sample(first_start, users=5, days=2)

    assert not first_start.exists()


async def filters() -> list[str]:
    async with get_session_factory()() as session:
        fields = await session.scalars(
            select(ConnectionFilterField).order_by(ConnectionFilterField.sort_order)
        )
        labels = [field.label for field in fields]
    await close_product_db()
    return labels


async def delete_all_connections():
    async with get_session_factory()() as session:
        await session.execute(delete(Connection))
        await session.commit()
    await close_product_db()

"""The API on top of a small database that the test has just built."""

from collections.abc import Generator
from contextlib import contextmanager

from starlette.testclient import TestClient

from services.analytics.main import app
from services.analytics.services.connection_executor import (
    AnalyticsDatabase,
    get_analytics_db,
)


@contextmanager
def api_over(db: AnalyticsDatabase) -> Generator[TestClient]:
    """Closes ``db`` at the end: an open DuckDB keeps about 60 threads."""
    app.dependency_overrides[get_analytics_db] = lambda: db
    try:
        with db, TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()

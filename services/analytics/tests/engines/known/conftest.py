"""A database of its own for each tool that the search knows."""

from collections.abc import Callable, Iterator

import pytest

from services.analytics.backends import get_backend


@pytest.fixture(scope="module")
def filled(api, request) -> Iterator[Callable[[str, str], str]]:
    """A connection to a new database: ``filled("postgresql", "CREATE TABLE …; …")``."""
    connections, undo = [], []

    def filled(engine: str, script: str) -> str:
        credentials = request.getfixturevalue(f"{engine}_credentials")
        backend = get_backend(engine)

        def run(credentials: dict, *steps: str) -> None:
            conn = backend.open(backend.parse_credentials(credentials), read_only=False)
            for step in steps:
                if step.strip():
                    backend.execute(conn, step, None)
            conn.close()

        name = f"test_{request.module.__name__.split('_')[-1]}"
        run(credentials, f"DROP DATABASE IF EXISTS {name}", f"CREATE DATABASE {name}")
        undo.append(lambda: run(credentials, f"DROP DATABASE {name}"))
        inside = {**credentials, "database": name}
        run(inside, *script.split(";"))
        body = {"name": name, "db_type": engine, "credentials": inside}
        connections.append(api.post("/api/connections/", json=body).json()["id"])
        return connections[-1]

    yield filled
    for connection in connections:
        api.delete(f"/api/connections/{connection}")
    for drop in undo:
        drop()

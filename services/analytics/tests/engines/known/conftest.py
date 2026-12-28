"""What the tests of a tool ask: search its tables, keep the setup, open a page."""

import pytest


@pytest.fixture
def search(api, filled, engine):
    """The connection to the tables of a tool, and what the search finds in them."""

    def search(script: str, **answers: list[str]) -> tuple[str, dict]:
        connection = filled(engine, script)
        url = f"/api/connections/{connection}/discover"
        found = api.post(url, json={"answers": answers})
        assert found.status_code == 200, found.text
        return connection, found.json()

    return search


@pytest.fixture
def read(api):
    """Saves what the search found, then asks a page."""

    def read(connection: str, found: dict, page: str, **params) -> list[dict]:
        url = f"/api/connections/{connection}/schema"
        assert api.put(url, json=found["settings"]).status_code == 200
        asked = {"connection_id": connection, **params}
        answer = api.get(f"/api/{page}", params=asked)
        assert answer.status_code == 200, answer.text
        return answer.json()["data"]

    return read


@pytest.fixture
def count(read):
    """How many times each thing was done, and by how many people."""

    def count(connection: str, found: dict) -> dict[str, tuple[int, int]]:
        asked = {
            "row_dimensions": "event_name",
            "measures": "count_events,unique_users",
        }
        return {
            row["event_name"]: (row["count_events"], row["unique_users"])
            for row in read(connection, found, "pivot", **asked)
        }

    return count


@pytest.fixture
def add_up(read):
    """A number, such as "sum:amount", for each value of a property."""

    def add_up(connection: str, found: dict, by: str, what: str, of: str = "") -> dict:
        asked = {"row_dimensions": by, "measures": what}
        if of:
            asked["event_filter"] = of
        rows = read(connection, found, "pivot", **asked)
        return {row[by]: row[what.replace(":", "_")] for row in rows}

    return add_up


@pytest.fixture
def funnel(read):
    """How many people reach each step."""

    def funnel(connection: str, found: dict, *steps: str) -> list[int]:
        rows = read(connection, found, "path-funnel", events=",".join(steps))
        return [row["users"] for row in rows]

    return funnel

"""What a search asks for. A warehouse needs half a second for any question, and its
time is paid for: the number of questions cannot follow the number of tables."""

import duckdb
import pytest

from services.analytics.backends.duckdb import DuckDBBackend
from services.analytics.discovery import search, tables
from services.analytics.discovery.ask import Question

# What a loader adds to every table. The first one is never twice the same.
LOADER = "uuid() AS _airbyte_raw_id, TIMESTAMP '2026-02-01' AS _airbyte_extracted_at"
CREATED = "TIMESTAMP '2026-01-01' + INTERVAL (i) HOUR AS created_at"
SHOP = f"""
    CREATE TABLE users AS SELECT i AS id, 'badge ' || i AS badge, 'User ' || i AS name,
        {CREATED}, {LOADER} FROM range(1, 101) t(i);
    CREATE TABLE orders AS SELECT i AS id, 1 + i % 100 AS user_id, {CREATED}, {LOADER}
        FROM range(1, 301) t(i);
    CREATE TABLE doors AS SELECT i AS id, 'badge ' || (1 + i % 100) AS badge,
        {CREATED}, {LOADER} FROM range(1, 301) t(i);
    CREATE TABLE things_0 (id INTEGER PRIMARY KEY);
    INSERT INTO things_0 FROM range(1, 51);
"""
OTHER = f"""
    CREATE TABLE things_{{number}} (id INTEGER PRIMARY KEY, user_id INTEGER,
        part_of INTEGER REFERENCES things_{{before}} (id), name VARCHAR,
        created_at TIMESTAMP, _airbyte_raw_id VARCHAR, _airbyte_extracted_at TIMESTAMP);
    INSERT INTO things_{{number}} SELECT i AS id, i AS user_id, i AS part_of,
        'Thing {{number}} ' || i AS name, {CREATED}, {LOADER} FROM range(1, 51) t(i);
"""


class Listening(DuckDBBackend):
    def __init__(self):
        super().__init__()
        self.asked: list[str] = []

    def execute(self, conn, query, params):
        self.asked.append(query)
        return super().execute(conn, query, params)


@pytest.fixture
def shop():
    with duckdb.connect() as conn:
        conn.execute(SHOP)
        for number in range(1, 57):
            conn.execute(OTHER.format(number=number, before=number - 1))
        yield conn


@pytest.fixture(params=["small tables", "large tables"])
def size(request, monkeypatch):
    """Of a large table, the first rows do not say everything."""
    if request.param == "large tables":
        monkeypatch.setattr(tables, "FIRST_ROWS", 20)


def test_a_search_in_sixty_tables_asks_little(shop, size):
    backend = Listening()
    search(backend, shop, {})
    assert len(backend.asked) < 30


@pytest.fixture
def questions(shop) -> dict[str, Question]:
    found = search(DuckDBBackend(), shop, {})
    assert found
    return {question.id: question for question in found.questions}


def test_it_finds_what_leads_to_the_people(size, questions):
    # The things have a user too, and one each: they are not people.
    assert [option.value for option in questions["people"].options] == ["users"]
    actions = {option.value for option in questions["actions"].options}
    # By the name of a column, then by a badge that both tables have.
    assert {"orders.created_at", "doors.created_at", "things_56.created_at"} < actions


def test_nobody_did_what_a_loader_did(questions):
    actions = {option.value for option in questions["actions"].options}
    assert not [action for action in actions if "airbyte" in action]


class Restricted(DuckDBBackend):
    """As a role of PostgreSQL that has no right to one of the columns."""

    def execute(self, conn, query, params):
        if '"customer_id"' in query:
            raise duckdb.PermissionException("permission denied")
        return super().execute(conn, query, params)


def test_a_key_that_cannot_be_read_leads_nowhere():
    with duckdb.connect() as conn:
        conn.execute("""
            CREATE TABLE customers (id INTEGER PRIMARY KEY, created_at TIMESTAMP);
            CREATE TABLE orders (
                customer_id INTEGER REFERENCES customers (id), paid_at TIMESTAMP);
            INSERT INTO customers VALUES (1, '2026-01-01'), (2, '2026-01-02');
            INSERT INTO orders VALUES (1, '2026-01-03'), (2, '2026-01-04')
        """)
        asked = search(Restricted(), conn, {})
    assert asked
    assert asked.found.notes == ["orders.customer_id cannot be read, and is left out."]

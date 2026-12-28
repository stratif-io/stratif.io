"""What only MySQL and MariaDB do, each question on both servers."""

import json
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor

import pytest

from services.analytics.backends import mysql
from services.analytics.backends.mysql import connection
from services.analytics.tests.engines.conftest import backend_of
from services.event_simulator.seeder_mysql import MySQLSeeder

pytestmark = pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("mysql", "mariadb")
    ],
    indirect=True,
)
JANUARY = {"start_date": "2024-01-01", "end_date": "2024-01-31"}
Mapped = Callable[..., Callable[..., dict]]


@pytest.fixture(scope="module")
def mapped(api, filled, engine) -> Mapped:
    """Tables of your own, set up by hand: ``ask = mapped("CREATE TABLE …")``."""

    def mapped(script: str, **settings: str) -> Callable[..., dict]:
        connection = filled(engine, script)
        url = f"/api/connections/{connection}/schema"
        found = api.get(f"{url}/detect").json()
        body = {
            "events_table": found["events_table"],
            "custom_properties": found["proposed_custom_properties"],
            **found["suggestions"],
            **settings,
        }
        saved = api.put(url, json=body)
        assert saved.status_code == 200, saved.text

        def ask(page: str, **params: str) -> dict:
            asked = {"connection_id": connection, **params}
            response = api.get(f"/api/{page}", params=asked)
            assert response.status_code == 200, response.text
            return response.json()

        ask.connection = connection  # ty: ignore[missing-attribute]
        return ask

    return mapped


@pytest.fixture(scope="module")
def root(engine, credentials) -> Iterator[Callable[..., list]]:
    """What the owner of the server does: ``root("CREATE USER …")``."""
    backend = backend_of(engine)
    conn = backend.open(backend.parse_credentials(credentials), read_only=False)
    yield lambda sql: backend.execute(conn, sql, None)
    conn.close()


@pytest.fixture
def opened(engine, credentials) -> Iterator[Callable]:
    """A connection like the one of the pages, or with other credentials."""
    backend, connections = backend_of(engine), []

    def opened(**changes: str):
        given = backend.parse_credentials({**credentials, **changes})
        connections.append(backend.open(given))
        return connections[-1]

    yield opened
    for conn in connections:
        if conn.open:
            conn.close()


# ── The session ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "write",
    [
        "INSERT INTO test_written VALUES (1)",
        "UPDATE test_written SET a = 2",
        "CREATE TABLE test_other (a INT)",
        "DROP TABLE test_written",
        "TRUNCATE TABLE test_written",
    ],
)
def test_the_server_refuses_to_write(engine, root, opened, write):
    root("CREATE TABLE IF NOT EXISTS test_written (a INT)")
    with pytest.raises(Exception, match="READ ONLY"):
        backend_of(engine).execute(opened(), write, None)
    root("DROP TABLE test_written")


def test_two_queries_are_not_one(engine, opened):
    with pytest.raises(Exception, match="SQL syntax"):
        backend_of(engine).execute(opened(), "SELECT 1; SELECT 2", None)


def test_the_server_stops_a_query_that_nobody_waits_for(engine, opened, monkeypatch):
    monkeypatch.setattr(mysql, "QUERY_SECONDS", 1)
    conn, started = opened(), time.monotonic()
    # SLEEP alone gives an answer when it is stopped.
    slow = "SELECT COUNT(*) FROM information_schema.tables WHERE SLEEP(5) = 0"
    with pytest.raises(Exception, match="execution") as stopped:
        backend_of(engine).execute(conn, slow, None)
    assert time.monotonic() - started < 4
    assert not backend_of(engine).is_connection_error(stopped.value)
    assert backend_of(engine).execute(conn, "SELECT 1", None) == [(1,)]


@pytest.fixture
def far_from_utc(root) -> Iterator[None]:
    [(before,)] = root("SELECT @@global.time_zone")
    root("SET GLOBAL time_zone = '+05:00'")
    yield
    root(f"SET GLOBAL time_zone = '{before}'")


@pytest.mark.usefixtures("far_from_utc")
def test_the_days_are_those_of_utc(mapped):
    """TIMESTAMP is a moment, that a server shows in its own time zone."""
    ask = mapped("""
        CREATE TABLE late (user_id INT, event_name VARCHAR(20), ts timestamp NULL);
        INSERT INTO late VALUES (1, 'signup', '2024-01-01 23:30:00')
    """)
    days = ask("mission-control/trend", metric="total_events", **JANUARY)["data"]
    assert [day["date"][:10] for day in days if day["value"]] == ["2024-01-01"]


@pytest.mark.parametrize("password", ["pass word", "mot€ dé pässe", "100%'\"\\", ""])
def test_a_password_can_have_any_letter(engine, root, opened, password):
    written = password.replace("\\", "\\\\").replace("'", "\\'")
    root("DROP USER IF EXISTS 'test_zoé'@'%'")
    root(f"CREATE USER 'test_zoé'@'%' IDENTIFIED BY '{written}'")
    try:
        conn = opened(user="test_zoé", password=password, database="")
        who = backend_of(engine).execute(conn, "SELECT CURRENT_USER()", None)
        assert who == [("test_zoé@%",)]
    finally:
        root("DROP USER 'test_zoé'@'%'")


# ── A connection that several pages share ────────────────────────────────────


def test_each_thread_has_its_own_answer(engine, opened):
    """The driver would mix them up."""
    conn, backend = opened(), backend_of(engine)
    with ThreadPoolExecutor(8) as threads:
        answers = threads.map(
            lambda n: backend.execute(conn, f"SELECT {n}, SLEEP(0.01)", None), range(40)
        )
        assert [answer[0][0] for answer in answers] == list(range(40))


def test_a_connection_that_the_server_closed_is_one_to_replace(engine, root, opened):
    conn, backend = opened(), backend_of(engine)
    root(f"KILL {conn.thread_id()}")
    for _ in range(2):
        with pytest.raises(Exception) as lost:
            backend.execute(conn, "SELECT 1", None)
        assert backend.is_connection_error(lost.value)


def test_closing_one_does_not_wait_for_the_page_that_reads_it(
    engine, credentials, root
):
    """Somebody who corrects the connection does not wait for a slow page."""
    backend = backend_of(engine)
    conn = backend.open(backend.parse_credentials(credentials))
    number = conn.thread_id()
    slow = "SELECT SLEEP(1) UNION ALL SELECT 1 FROM information_schema.columns"
    with ThreadPoolExecutor() as threads:
        answer = threads.submit(backend.execute, conn, slow, None)
        time.sleep(0.2)
        started = time.monotonic()
        conn.close()
        assert time.monotonic() - started < 0.5
        assert len(answer.result(timeout=5)) > 1000
    del conn
    time.sleep(0.2)
    assert number not in [row[0] for row in root("SHOW PROCESSLIST")]


def test_a_closed_connection_is_one_to_replace(engine, opened):
    conn, backend = opened(), backend_of(engine)
    conn.close()
    with pytest.raises(Exception, match="closed") as lost:
        backend.execute(conn, "SELECT 1", None)
    assert backend.is_connection_error(lost.value)


@pytest.mark.parametrize(
    ("changes", "said"),
    [
        ({"password": "wrong"}, "Access denied for user 'root'"),
        ({"database": "nowhere"}, "Unknown database 'nowhere'"),
        ({"port": "1"}, "Can't connect to MySQL server"),
    ],
)
def test_what_went_wrong_is_said_to_people(engine, opened, changes, said):
    with pytest.raises(Exception, match=f"^{said}") as refused:
        opened(**changes)
    assert backend_of(engine).is_connection_error(refused.value)


def test_an_old_server_is_said_to_be_too_old(engine, opened, monkeypatch):
    """Like MySQL 5.7, that does not know these letters. It has no WITH either."""
    monkeypatch.setattr(connection.PRODUCTS[engine], "exact", "utf8mb4_of_tomorrow")
    with pytest.raises(Exception, match=r"needs MySQL 8.*This server is \d") as old:
        opened()
    assert backend_of(engine).is_connection_error(old.value)


def test_a_wrong_query_is_not_a_lost_connection(engine, opened):
    with pytest.raises(Exception, match="^Unknown column 'nme'") as wrong:
        backend_of(engine).execute(opened(), "SELECT nme", None)
    assert not backend_of(engine).is_connection_error(wrong.value)


# ── SQL as people write it here ──────────────────────────────────────────────


@pytest.fixture(scope="module")
def paid(mapped) -> Callable[..., dict]:
    return mapped(
        """
        CREATE TABLE payments (person INT, name VARCHAR(20), paid_at DATETIME,
            plan VARCHAR(20), amount DECIMAL(10, 2));
        INSERT INTO payments VALUES
            (1, 'paid', '2024-01-05 09:00:00', 'pro', 12.50),
            (2, 'paid', '2024-02-05 09:00:00', 'free', 1),
            (2, 'left', '2024-02-06 09:00:00', 'free', NULL)
        """,
        user_id_field="person",
        timestamp_field="paid_at",
        event_name_field="name",
    )


@pytest.mark.parametrize(
    ("sql", "rows"),
    [
        ('SELECT COUNT(*) FROM events WHERE event_name = "paid"', [[2]]),
        ("SELECT COUNT(*) FROM events WHERE plan LIKE '%r%'", [[3]]),
        (
            "SELECT DATE_FORMAT(timestamp, '%Y-%m') AS month, COUNT(*) FROM events "
            "GROUP BY month ORDER BY month",
            [["2024-01", 1], ["2024-02", 2]],
        ),
        ("SELECT COUNT(*) FROM events WHERE plan = 'no' || user_id = 1", [[1]]),
        ("SELECT COUNT(*) # isn't it?\nFROM events;", [[3]]),
        ("SELECT SUM(amount) FROM payments", [["13.50"]]),
        ("SELECT 2 / 3 > 0.66666", [[1]]),
        ("SHOW TABLES", [["payments"]]),
    ],
)
def test_the_sql_page_reads_the_sql_of_the_server(api, paid, sql, rows):
    asked = {"connection_id": paid.connection}
    url = "/api/query-studio/execute"
    answer = api.post(url, params=asked, json={"sql": sql}).json()
    assert (answer["error"], answer["rows"]) == (None, rows)


def test_a_loose_group_is_what_the_server_makes_of_it(api, engine, paid):
    """An error on MySQL. MariaDB takes any row of the group."""
    sql = "SELECT plan, COUNT(*) FROM events"
    asked = {"connection_id": paid.connection}
    url = "/api/query-studio/execute"
    answer = api.post(url, params=asked, json={"sql": sql}).json()
    assert ("GROUP BY" in str(answer["error"])) is (engine == "mysql")


def test_a_query_can_have_the_comments_of_mysql(api, engine, mapped, paid):
    query = "SELECT * FROM payments # don't ask why?\nWHERE amount > 0 -- 100%?"
    url = f"/api/connections/{paid.connection}/schema"
    before = api.get(url).json()
    api.put(url, json={**before, "events_query": query})
    counted = paid("mission-control/metric", metric="total_events", **JANUARY)
    api.put(url, json=before)
    assert counted["current"] == 1


# ── What the tables hold ─────────────────────────────────────────────────────

# A column of each kind, what is written in it, and what a page shows of it.
KINDS = {
    "tinyint(1)": ("1", 1),
    "bit(1)": ("b'1'", 1),
    "bit(8)": ("b'101'", 5),
    "smallint unsigned": ("65535", 65535),
    "bigint unsigned": ("18446744073709551615", 18446744073709551615),
    "decimal(26,8)": ("12.5", "12.50000000"),
    "double": ("0.25", 0.25),
    "date": ("'2024-01-05'", "2024-01-05"),
    "datetime(3)": ("'2024-01-05 09:00:00.250'", "2024-01-05T09:00:00.250000"),
    "time": ("'-26:30:00'", "-26:30:00"),
    "year": ("2024", 2024),
    "char(36)": ("'Zoé 🎈'", "Zoé 🎈"),
    "varchar(20) character set latin1": ("'Zoé'", "Zoé"),
    "char(2) character set ascii collate ascii_bin": ("'FR'", "FR"),
    "longtext": ("'long'", "long"),
    "enum('XS','S')": ("'XS'", "XS"),
    "set('a','b')": ("'a,b'", "a,b"),
    "binary(16)": (
        "UNHEX('A0EEBC999C0B4EF8BB6D6BB9BD380A11')",
        "A0EEBC999C0B4EF8BB6D6BB9BD380A11",
    ),
    "varbinary(255)": ("'Main_Page é'", "Main_Page é"),
    "blob": ("UNHEX('FF00')", "FF00"),
    "json": ("""'["a", 1]'""", '["a", 1]'),
}


@pytest.fixture(scope="module")
def everything(mapped) -> Callable[..., dict]:
    columns = ", ".join(f"c{n} {kind}" for n, kind in enumerate(KINDS))
    values = ", ".join(written for written, _ in KINDS.values())
    return mapped(f"""
        CREATE TABLE everything (user_id INT, timestamp DATETIME, name VARCHAR(20),
            place POINT, {columns});
        INSERT INTO everything VALUES
            (1, '2024-01-05 09:00:00', 'seen', ST_GeomFromText('POINT(1 2)'), {values})
    """)


@pytest.mark.parametrize("kind", KINDS)
def test_a_column_of_any_kind_is_a_property(everything, kind):
    name, shown = f"c{list(KINDS).index(kind)}", KINDS[kind][1]
    asked = {"row_dimensions": name, "measures": "count_events"}
    assert everything("pivot", **asked)["data"] == [{name: shown, "count_events": 1}]


def test_the_sql_page_shows_them_all(api, everything):
    asked = {"connection_id": everything.connection}
    url = "/api/query-studio/execute"
    answer = api.post(url, params=asked, json={"sql": "SELECT * FROM everything"})
    assert answer.status_code == 200, answer.text
    assert not answer.json()["error"]
    [row] = answer.json()["rows"]
    assert [str(value) for value in row[4:]] == [
        str(shown) for _, shown in KINDS.values()
    ]


def test_the_search_reads_them_too(api, everything):
    url = f"/api/connections/{everything.connection}/discover"
    found = api.post(url, json={})
    assert found.status_code == 200, found.text
    assert found.json()["notes"] == []


NEVER = "0000-00-00 00:00:00"


def test_the_tables_are_those_of_the_database_of_the_connection(api, filled, engine):
    """A server often has several applications, and the form names one of them."""
    tables = """
        CREATE TABLE {people} (id INTEGER PRIMARY KEY, created_at DATETIME);
        CREATE TABLE orders (id INTEGER PRIMARY KEY, {person}_id INTEGER,
            created_at DATETIME, FOREIGN KEY ({person}_id) REFERENCES {people} (id));
        INSERT INTO {people} VALUES (1, '2024-01-01 09:00:00');
        INSERT INTO orders VALUES (1, 1, '2024-01-02 09:00:00')
    """
    of_another = filled(engine, tables.format(people="customers", person="customer"))
    connection = filled(engine, tables.format(people="patients", person="patient"))
    for id, person in ((of_another, "customer"), (connection, "patient")):
        found = api.post(f"/api/connections/{id}/discover", json={}).json()
        assert "schema" not in [question["id"] for question in found["questions"]]
        names = {action["name"] for action in found["preview"]["actions"]}
        assert names == {f"{person} created", "order created"}
        proposed = api.get(f"/api/connections/{id}/tables").json()["tables"]
        assert {table["full_name"] for table in proposed} == {f"{person}s", "orders"}


def test_a_date_full_of_zeros_is_no_event(mapped):
    ask = mapped(f"""
        SET sql_mode = '';
        CREATE TABLE orders (user_id BIGINT UNSIGNED, name VARCHAR(20), date DATETIME);
        INSERT INTO orders VALUES
            (1, 'paid', '2024-01-05 09:00:00'), (1, 'paid', '{NEVER}'), (2, 'paid', '{NEVER}')
    """)
    assert (
        ask("mission-control/metric", metric="total_events", **JANUARY)["current"] == 1
    )
    assert [person["user_id"] for person in ask("users")["data"]] == [1]
    assert ask("raw/events")["total"] == 1


UUIDS = """
    CREATE TABLE customer (id BINARY(16) PRIMARY KEY, is_test BIT(1), created_at DATETIME(3));
    CREATE TABLE orders (id BINARY(16) PRIMARY KEY, customer_id BINARY(16),
        ordered_at DATETIME(3), FOREIGN KEY (customer_id) REFERENCES customer(id));
    INSERT INTO customer VALUES
        (UNHEX('A0EEBC999C0B4EF8BB6D6BB9BD380A11'), 0, '2024-01-01 09:00:00'),
        (UNHEX('B0EEBC999C0B4EF8BB6D6BB9BD380A11'), 0, '2024-01-02 09:00:00'),
        (UNHEX('C0EEBC999C0B4EF8BB6D6BB9BD380A11'), 1, '2024-01-03 09:00:00');
    INSERT INTO orders VALUES
        (UNHEX('01'), UNHEX('A0EEBC999C0B4EF8BB6D6BB9BD380A11'), '2024-01-05 09:00:00'),
        (UNHEX('02'), UNHEX('A0EEBC999C0B4EF8BB6D6BB9BD380A11'), '2024-01-06 09:00:00'),
        (UNHEX('03'), UNHEX('C0EEBC999C0B4EF8BB6D6BB9BD380A11'), '2024-01-06 10:00:00')
"""


def test_people_can_have_an_identifier_in_bytes(api, filled, engine):
    """As in Shopware, or wherever a UUID has 16 bytes. A bit says yes or no."""
    connection = filled(engine, UUIDS)
    url = f"/api/connections/{connection}"
    found = api.post(f"{url}/discover", json={}).json()
    questions = {question["id"]: question["answer"] for question in found["questions"]}
    assert questions["left_out"] == ["is_test"]
    done = {one["name"]: one["events"] for one in found["preview"]["actions"]}
    assert done == {"customer created": 2, "order": 2}
    assert api.put(f"{url}/schema", json=found["settings"]).status_code == 200
    people = api.get("/api/users", params={"connection_id": connection}).json()["data"]
    assert {(one["user_id"], one["event_count"]) for one in people} == {
        ("A0EEBC999C0B4EF8BB6D6BB9BD380A11", 3),
        ("B0EEBC999C0B4EF8BB6D6BB9BD380A11", 1),
    }


APART = """
    CREATE TABLE users (id INT PRIMARY KEY, login VARCHAR(50), created_at DATETIME)
        COLLATE utf8mb4_general_ci;
    CREATE TABLE visits (login VARCHAR(50), action VARCHAR(50), visited_at DATETIME)
        COLLATE utf8mb4_unicode_ci;
    CREATE TABLE clicks (login VARCHAR(50), action VARCHAR(50), clicked_at DATETIME)
        COLLATE utf8mb4_general_ci;
    CREATE TABLE logs (login VARCHAR(50) CHARACTER SET latin1, action VARCHAR(50) CHARACTER SET latin1,
        logged_at DATETIME);
    INSERT INTO users VALUES (1, 'ann', '2024-01-01 09:00:00'), (2, 'zoé', '2024-01-02 09:00:00');
    INSERT INTO visits VALUES ('ann', 'home', '2024-01-03 09:00:00'),
        ('zoé', 'home', '2024-01-03 10:00:00'), ('zoé', 'help', '2024-01-03 10:01:00');
    INSERT INTO clicks VALUES ('ann', 'buy', '2024-01-03 09:01:00'),
        ('ann', 'pay', '2024-01-03 09:02:00'), ('zoé', 'buy', '2024-01-03 10:02:00');
    INSERT INTO logs VALUES ('ann', 'login', '2024-01-04 09:00:00'),
        ('zoé', 'login', '2024-01-04 10:00:00'), ('zoé', 'logout', '2024-01-04 11:00:00')
"""


def test_tables_with_other_letters_are_read_together(api, filled, engine):
    """The server refuses to compare them, or to put them in the same list."""
    url = f"/api/connections/{filled(engine, APART)}/discover"
    response = api.post(url, json={"answers": {"people": ["users"]}})
    assert response.status_code == 200, response.text
    assert response.json()["notes"] == []
    done = {one["name"]: one["events"] for one in response.json()["preview"]["actions"]}
    assert done == {"home": 2, "help": 1, "buy": 2, "pay": 1, "login": 2, "logout": 1}


def test_what_a_json_says_is_read_as_it_is(mapped):
    ask = mapped("""
        CREATE TABLE hits (user_id INT, timestamp DATETIME, event_name VARCHAR(20),
            said TEXT);
        INSERT INTO hits VALUES
            (1, '2024-01-05 09:00:00', 'a', '{"plan": "pro", "page": {"url": "/é"}}'),
            (1, '2024-01-05 09:00:00', 'b', '{"plan": null}'),
            (1, '2024-01-05 09:00:00', 'c', '{"plan": "null"}'),
            (1, '2024-01-05 09:00:00', 'd', '{"plan": true}'),
            (1, '2024-01-05 09:00:00', 'e', '{"plan": ["x"]}'),
            (1, '2024-01-05 09:00:00', 'f', 'not a json'),
            (1, '2024-01-05 09:00:00', 'g', ''),
            (1, '2024-01-05 09:00:00', 'h', NULL)
    """)
    asked = {"row_dimensions": "event_name,plan,page.url", "measures": "count_events"}
    rows = {row["event_name"]: row for row in ask("pivot", **asked)["data"]}
    assert {name: row["plan"] for name, row in rows.items()} == {
        **{"a": "pro", "b": None, "c": "null", "d": "true", "e": '["x"]'},
        **{"f": None, "g": None, "h": None},
    }
    assert rows["a"]["page.url"] == "/é"


def test_less_than_a_second_counts(mapped):
    ask = mapped("""
        CREATE TABLE clicks (user_id INT, event_name VARCHAR(20), timestamp DATETIME(6));
        INSERT INTO clicks VALUES
            (1, 'open', '2024-01-05 09:00:00.100000'),
            (1, 'close', '2024-01-05 09:00:00.600000'),
            (1, 'open', '2024-01-05 09:30:00.600001')
    """)
    visits = ask("raw/sessions")["data"]
    assert sorted(float(visit["duration_sec"]) for visit in visits) == [0, 0.5]


def test_an_account_that_can_only_read_is_enough(
    api, engine, root, credentials, filled
):
    connection = filled(engine, UUIDS)
    [(database,)] = root(
        "SELECT MAX(table_schema) FROM information_schema.tables "
        "WHERE table_name = 'customer'"
    )
    root("DROP USER IF EXISTS 'test_reader'@'%'")
    root("CREATE USER 'test_reader'@'%' IDENTIFIED BY 'test'")
    root(f"GRANT SELECT ON {database}.* TO 'test_reader'@'%'")
    account = {"user": "test_reader", "password": "test", "database": database}
    url = f"/api/connections/{connection}"
    try:
        saved = api.patch(url, json={"credentials": account})
        assert saved.status_code == 200, saved.text
        found = api.post(f"{url}/discover", json={})
        assert found.status_code == 200, found.text
        assert found.json()["preview"]["people"] == 2
        backend = backend_of(engine)
        conn = backend.open(backend.parse_credentials({**credentials, **account}))
        [orders] = [t for t in backend.read_tables(conn) if t.name == "orders"]
        assert orders.links == {"customer_id": ("customer", "id")}
        conn.close()
    finally:
        api.patch(url, json={"credentials": credentials})
        root("DROP USER 'test_reader'@'%'")


# ── The seeder ───────────────────────────────────────────────────────────────


def test_the_sample_events_are_found_and_read(
    engine, credentials, root, opened, tmp_path, monkeypatch
):
    config = tmp_path / "connections.yaml"  # JSON is valid YAML
    config.write_text(json.dumps({"backends": {"mysql": {"credentials": credentials}}}))
    monkeypatch.setenv("STRATIFIO_CONNECTIONS_FILE", str(config))
    monkeypatch.setenv("SEED_USERS", "20")
    monkeypatch.setenv("SEED_DAYS", "3")
    MySQLSeeder().seed()
    seeded = MySQLSeeder().seed()  # it takes the place of the first one

    backend, conn = backend_of(engine), opened()
    found = backend.detect_schema(conn, "stratifio_events")
    count = "SELECT COUNT(*), COUNT(DISTINCT user_id) FROM stratifio_events"
    counted = backend.execute(conn, count, None)
    conn.close()
    root("DROP TABLE stratifio_events")
    assert counted == [(seeded["total_events"], seeded["total_users"])]
    assert found.suggestions["timestamp_field"] == "timestamp"
    assert {"country", "city"} <= {p["name"] for p in found.proposed_custom_properties}

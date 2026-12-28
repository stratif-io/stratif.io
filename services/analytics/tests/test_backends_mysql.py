"""The MySQL backend without a server. With one: see ``engines/test_mysql.py``."""

from unittest.mock import MagicMock

import pytest
from pymysql.err import InterfaceError, OperationalError

from services.analytics.backends.base import DatabaseBackend
from services.analytics.backends.mysql import MySQLBackend

CREDENTIALS = {"host": "h", "database": "d", "user": "u", "password": "hunter2"}


@pytest.fixture
def backend() -> MySQLBackend:
    return MySQLBackend()


def test_it_has_all_that_an_engine_needs(backend):
    assert isinstance(backend, DatabaseBackend)
    assert (backend.dialect_name, backend.identifier_quote_char) == ("mysql", "`")


def test_the_port_is_the_usual_one(backend):
    assert backend.parse_credentials(CREDENTIALS).port == 3306


def test_the_password_is_not_in_the_address_that_is_shown(backend):
    address = backend.connection_string(backend.parse_credentials(CREDENTIALS))
    assert address == "mysql://u:****@h:3306/d"


def test_requests_share_four_connections_in_turn(backend):
    credentials = backend.parse_credentials(CREDENTIALS)
    keys = [backend.pool_key("c1", credentials) for _ in range(8)]
    assert keys[:4] == keys[4:]
    assert len(set(keys)) == 4


def test_a_wrong_query_is_not_a_lost_connection(backend):
    assert backend.is_connection_error(InterfaceError("The connection was closed"))
    assert not backend.is_connection_error(OperationalError(1054, "Unknown column"))
    assert not backend.is_connection_error(ValueError("no"))


def test_a_value_never_goes_into_the_text_of_the_query(backend):
    conn = MagicMock()
    conn.ask.return_value = (["n"], [(1,)])
    query = "SELECT 1 FROM t WHERE a LIKE '%?%' AND b = ? # who?"
    assert backend.execute(conn, query, ["x"]) == [(1,)]
    conn.ask.assert_called_once_with(
        "SELECT 1 FROM t WHERE a LIKE '%%?%%' AND b = %s # who?", ["x"]
    )


def test_a_percent_is_only_a_sign_without_a_value(backend):
    conn = MagicMock()
    conn.ask.return_value = (["n"], [])
    backend.execute(conn, "SELECT 5 % 3, DATE_FORMAT(d, '%Y')", None)
    conn.ask.assert_called_once_with("SELECT 5 % 3, DATE_FORMAT(d, '%Y')")


def test_the_events_come_first_in_a_query(backend):
    events = "(SELECT * FROM raw)"
    assert backend.prepend_events_cte(events, "SELECT 1 FROM events") == (
        "WITH events AS (SELECT * FROM raw) SELECT 1 FROM events"
    )
    steps = "WITH people AS (SELECT 1) SELECT 1 FROM people"
    assert backend.prepend_events_cte(events, steps) == (
        "WITH events AS (SELECT * FROM raw), people AS (SELECT 1) SELECT 1 FROM people"
    )
    assert backend.prepend_events_cte(events, " SHOW TABLES ") == "SHOW TABLES"


def test_a_key_of_a_json_can_have_any_name(backend):
    found = backend.json_extract_string("said", """it's "so".plan""")
    assert """'$."it\\'s \\\\"so\\\\""."plan"'""" in found

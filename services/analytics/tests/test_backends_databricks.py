"""Tests for the Databricks database backend (mock-based)."""

from unittest.mock import MagicMock

import pytest
from databricks.sql.exc import (
    DatabaseError,
    InterfaceError,
    RequestError,
    ServerOperationError,
)

from services.analytics.backends.base import ColumnInfo, DatabaseBackend, TableInfo
from services.analytics.backends.databricks import DatabricksBackend
from services.analytics.backends.databricks.credentials import DatabricksCredentials


@pytest.fixture
def backend():
    return DatabricksBackend()


def _make_conn(rows=None):
    cursor = MagicMock()
    cursor.description = [("col",)]
    cursor.fetchall.return_value = rows or []
    conn = MagicMock()
    conn.cursor.return_value = cursor
    return conn, cursor


def _answering(answers: dict[str, list[tuple]], is_silent: bool = False) -> MagicMock:
    """A connection that knows these queries. It refuses the others, or finds nothing."""
    conn, cursor = _make_conn()
    cursor.execute.side_effect = lambda sql, _=None: setattr(cursor, "asked", sql)
    cursor.fetchall.side_effect = lambda: (
        answers.get(cursor.asked, []) if is_silent else answers[cursor.asked]
    )
    return conn


class TestDatabricksIdentity:
    def test_dialect_name(self, backend):
        assert backend.dialect_name == "databricks"

    def test_identifier_quote_char(self, backend):
        assert backend.identifier_quote_char == "`"

    def test_use_pool_is_true(self, backend):
        assert backend.use_pool is True

    def test_implements_protocol(self, backend):
        assert isinstance(backend, DatabaseBackend)


class TestDatabricksCredentials:
    def test_valid(self):
        c = DatabricksCredentials(host="h", http_path="/p", token="t")
        assert c.host == "h"

    def test_parse_credentials(self, backend):
        creds = backend.parse_credentials(
            {"host": "h", "http_path": "/p", "token": "t"}
        )
        assert isinstance(creds, DatabricksCredentials)

    def test_requests_share_four_connections_in_turn(self, backend):
        creds = DatabricksCredentials(host="h", http_path="/p", token="t")
        keys = [backend.pool_key("c1", creds) for _ in range(8)]
        assert keys[:4] == keys[4:]
        assert len(set(keys)) == 4
        assert {key[0] for key in keys} == {"c1"}


class TestDatabricksExecution:
    def test_execute_converts_to_named_params(self, backend):
        conn, cursor = _make_conn([(42,)])
        backend.execute(conn, "SELECT * FROM t WHERE id = ?", ["abc"])
        call_args = cursor.execute.call_args
        assert ":p0" in call_args[0][0]

    def test_execute_no_params(self, backend):
        conn, cursor = _make_conn([(7,)])
        result = backend.execute(conn, "SELECT 7", None)
        assert result == [(7,)]

    def test_is_connection_error_false_for_generic(self, backend):
        assert backend.is_connection_error(ValueError("nope")) is False

    def test_a_refused_query_is_not_sent_again(self, backend):
        refused = ServerOperationError("[UNRESOLVED_COLUMN.WITH_SUGGESTION] nothing")
        assert backend.is_connection_error(refused) is False

    @pytest.mark.parametrize(
        "error",
        [
            DatabaseError("Invalid SessionHandle: SessionHandle [01f0]"),
            RequestError("Error during request to server"),
            InterfaceError("Cannot create cursor from closed connection"),
        ],
    )
    def test_a_lost_session_is_opened_again(self, backend, error):
        assert backend.is_connection_error(error) is True


class TestDatabricksBrowse:
    def test_browse_no_catalog_returns_catalogs(self, backend):
        conn, cursor = _make_conn([("main",), ("hive_metastore",)])
        items = backend.browse(conn, catalog=None, schema=None)
        assert all(i["kind"] == "catalog" for i in items)
        assert any(i["name"] == "main" for i in items)

    def test_browse_catalog_no_schema_returns_schemas(self, backend):
        conn, cursor = _make_conn([("default",)])
        items = backend.browse(conn, catalog="main", schema=None)
        assert all(i["kind"] == "schema" for i in items)

    @pytest.mark.parametrize(
        "listed", [("web", "events", False), ("hive_metastore", "web", "events", False)]
    )
    @pytest.mark.parametrize("is_silent", [False, True])
    def test_a_catalog_that_does_not_list_its_tables(self, backend, listed, is_silent):
        """``hive_metastore``, older than Unity Catalog, has no information_schema."""
        conn = _answering(
            {
                "SELECT current_catalog(), current_database()": [
                    ("hive_metastore", "web")
                ],
                "SHOW TABLES IN `hive_metastore`.`web`": [listed],
            },
            is_silent,
        )
        assert backend.get_tables(conn) == ["events"]
        assert backend.browse(conn, "hive_metastore", "web") == [
            {
                "name": "events",
                "full_name": "hive_metastore.web.events",
                "kind": "table",
            }
        ]


class TestDatabricksTables:
    @pytest.mark.parametrize("is_silent", [False, True])
    def test_a_catalog_that_does_not_list_its_columns(self, backend, is_silent):
        answers = {
            "SELECT current_database()": [("shop",)],
            "SHOW TABLES IN `shop`": [("shop", "orders", False), ("", "mine", True)],
            "DESCRIBE TABLE `shop`.`orders`": [
                ("id", "bigint", None),
                ("day", "date", None),
                ("# Partition Information", "", ""),
                ("# col_name", "data_type", "comment"),
                ("day", "date", None),
            ],
        }
        conn = _answering(answers, is_silent)
        columns = [ColumnInfo("id", "bigint"), ColumnInfo("day", "date")]
        assert backend.read_tables(conn) == [TableInfo("orders", columns)]

    def test_two_fields_with_the_same_name_are_two_properties(self, backend):
        kind = "struct<device:struct<name:string>,page:struct<name:string,views:int>>"
        answers = {
            "SELECT current_catalog(), current_database()": [("main", "web")],
            "SHOW TABLES IN `main`.`web`": [("web", "events", False)],
            "DESCRIBE TABLE `main`.`web`.`events`": [("about", kind, None)],
        }
        found = backend.detect_schema(_answering(answers), None)
        assert found.events_table == "main.web.events"
        assert found.proposed_custom_properties == [
            {"name": "device.name", "path": "about.device.name", "type": "string"},
            {"name": "page.name", "path": "about.page.name", "type": "string"},
            {"name": "page.views", "path": "about.page.views", "type": "number"},
        ]


class TestDatabricksCTE:
    def test_build_events_cte_uses_except(self, backend):
        cte = backend.build_events_cte("cat.sch.raw", "uid", "ts", "action", [])
        assert "EXCEPT" in cte.upper()
        assert "uid" in cte and "user_id" in cte

    def test_prepend_events_cte(self, backend):
        result = backend.prepend_events_cte(
            "(SELECT * FROM raw)", "SELECT 1 FROM events"
        )
        assert "WITH events AS" in result


class TestDatabricksSQLFragments:
    def test_date_trunc(self, backend):
        assert "DATE_TRUNC" in backend.date_trunc("day", "ts").upper()

    def test_cast_to_text_uses_string(self, backend):
        assert "STRING" in backend.cast_to_text("x").upper()

    def test_a_key_is_read_by_its_exact_name(self, backend):
        """After a dot, Databricks does not look at the capitals of a STRING."""
        read = backend.json_extract_string("`p`", "page.first-title")
        assert read == "TRY_CAST(`p`:['page']['first-title'] AS STRING)"

    def test_epoch_diff_seconds_uses_unix_timestamp(self, backend):
        assert "unix_timestamp" in backend.epoch_diff_seconds("a", "b").lower()

    def test_date_diff_days(self, backend):
        assert "DATEDIFF" in backend.date_diff_days("a", "b").upper()

    def test_extract_day_of_week(self, backend):
        """Databricks counts from 1 for Sunday."""
        assert backend.extract_day_of_week("ts") == "(DAYOFWEEK(ts) - 1)"

    def test_extract_quarter(self, backend):
        assert "QUARTER" in backend.extract_quarter("ts").upper()

    def test_identifier_quote_char_is_backtick(self, backend):
        assert backend.identifier_quote_char == "`"

    def test_date_trunc_day(self, backend):
        result = backend.date_trunc("day", "ts")
        assert "DATE_TRUNC" in result.upper() or "TRUNC" in result.upper()

    def test_date_diff_days_with_alias(self, backend):
        result = backend.date_diff_days("a", "b")
        assert "DATEDIFF" in result.upper() or "TIMESTAMPDIFF" in result.upper()

    def test_build_events_cte_no_exclude(self, backend):
        cte = backend.build_events_cte("raw", "uid", "ts", "action", [])
        assert "EXCLUDE" not in cte

    def test_interval_minutes_exceeded(self, backend):
        result = backend.interval_minutes_exceeded("a", "b", 30)
        assert "30" in result

    def test_cast_to_text(self, backend):
        result = backend.cast_to_text("x")
        assert "x" in result
        assert (
            "STRING" in result.upper()
            or "TEXT" in result.upper()
            or "VARCHAR" in result.upper()
        )

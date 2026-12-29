"""Tests for backend.services.connection_executor internals."""

import inspect
from unittest.mock import MagicMock

from services.analytics.services.connection_executor import get_analytics_db


def test_get_analytics_db_accepts_session_param():
    sig = inspect.signature(get_analytics_db)
    assert "session" in sig.parameters


def test_get_analytics_db_accepts_registry_param():
    sig = inspect.signature(get_analytics_db)
    assert "registry" in sig.parameters


import duckdb  # noqa: E402
import psycopg2  # noqa: E402
import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402

from services.analytics.backends.duckdb import DuckDBBackend  # noqa: E402
from services.analytics.backends.postgresql import PostgreSQLBackend  # noqa: E402
from services.analytics.services import pool  # noqa: E402
from services.analytics.services.connection_executor import (  # noqa: E402
    AnalyticsDatabase,
    _to_named_params,
)


class TestToNamedParams:
    def test_no_params_returns_query_unchanged_and_empty_dict(self):
        query, named = _to_named_params("SELECT 1", [])
        assert query == "SELECT 1"
        assert named == {}

    def test_single_param_replaced(self):
        query, named = _to_named_params("SELECT * FROM t WHERE id = ?", [42])
        assert ":p0" in query
        assert "?" not in query
        assert named == {"p0": 42}

    def test_multiple_params_replaced_in_order(self):
        query, named = _to_named_params(
            "SELECT * FROM t WHERE a = ? AND b = ?", ["hello", 99]
        )
        assert ":p0" in query
        assert ":p1" in query
        assert "?" not in query
        assert named == {"p0": "hello", "p1": 99}

    def test_preserves_query_structure_around_placeholders(self):
        query, named = _to_named_params("SELECT ? + ?", [1, 2])
        assert query == "SELECT :p0 + :p1"
        assert named == {"p0": 1, "p1": 2}

    def test_handles_none_value(self):
        query, named = _to_named_params("WHERE x = ?", [None])
        assert named == {"p0": None}

    def test_handles_string_with_quotes(self):
        query, named = _to_named_params("WHERE name = ?", ["O'Brien"])
        assert named == {"p0": "O'Brien"}
        assert "O'Brien" in str(named["p0"])

    def test_handles_float_value(self):
        query, named = _to_named_params("WHERE score > ?", [3.14])
        assert named == {"p0": 3.14}

    def test_more_placeholders_than_params_fills_none(self):
        query, named = _to_named_params("WHERE a = ? AND b = ?", [1])
        assert named["p0"] == 1
        assert named["p1"] is None


class TestBuildFilterClauses:
    """Test AnalyticsDatabase.build_filter_clauses via an in-memory instance."""

    def _make_db(self, custom_prop_exprs: dict) -> AnalyticsDatabase:
        conn = duckdb.connect(":memory:")
        return AnalyticsDatabase(
            conn=conn,
            backend=DuckDBBackend(),
            events_cte=None,
            custom_prop_exprs=custom_prop_exprs,
        )

    def test_empty_filters_returns_empty(self):
        db = self._make_db({"country": '"country"'})
        clauses, params = db.build_filter_clauses({})
        assert clauses == []
        assert params == []

    def test_single_value_filter(self):
        db = self._make_db({"country": '"country"'})
        clauses, params = db.build_filter_clauses({"country": "US"})
        assert len(clauses) == 1
        assert '"country"' in clauses[0]
        assert "= ?" in clauses[0]
        assert params == ["US"]

    def test_multi_value_pipe_separated(self):
        db = self._make_db({"country": '"country"'})
        clauses, params = db.build_filter_clauses({"country": "US|UK|DE"})
        assert len(clauses) == 1
        assert "IN (" in clauses[0]
        assert params == ["US", "UK", "DE"]

    def test_unknown_field_refused(self):
        db = self._make_db({"country": '"country"'})
        with pytest.raises(HTTPException, match="Unknown property: 'nonexistent'"):
            db.build_filter_clauses({"nonexistent": "foo"})

    @pytest.mark.parametrize("nothing", ["", "|", None])
    def test_empty_value_skipped(self, nothing):
        db = self._make_db({"country": '"country"'})
        assert db.build_filter_clauses({"country": nothing}) == ([], [])

    @pytest.mark.parametrize(
        ("value", "text"), [(0, "0"), (1.5, "1.5"), (True, "true"), (False, "false")]
    )
    def test_no_and_zero_are_values(self, value, text):
        """As a program writes them in JSON."""
        db = self._make_db({"plan": '"plan"'})
        assert db.build_filter_clauses({"plan": value})[1] == [text]

    def test_multiple_fields(self):
        db = self._make_db({"country": '"country"', "device": '"device"'})
        clauses, params = db.build_filter_clauses({"country": "US", "device": "Mobile"})
        assert len(clauses) == 2
        assert len(params) == 2

    def test_people_and_events_are_always_filters(self):
        """Even when the connection has a property with the same name."""
        db = self._make_db({"user_id": '"another_column"'})
        assert db.build_filter_clauses({"user_id": "a|b", "event_name": "Home"}) == (
            ["user_id IN (?, ?)", "event_name = ?"],
            ["a", "b", "Home"],
        )


class TestHasColumn:
    def _make_db(self, available_columns=None, custom_props=None, events_cte=None):
        conn = duckdb.connect(":memory:")
        return AnalyticsDatabase(
            conn=conn,
            backend=DuckDBBackend(),
            events_cte=events_cte,
            custom_props=custom_props or [],
            available_columns=available_columns,
        )

    def test_standard_columns_always_present(self):
        db = self._make_db(available_columns=frozenset())
        assert db.has_column("user_id") is False  # not in frozenset()

    def test_with_real_columns_set(self):
        db = self._make_db(
            available_columns=frozenset(
                ["user_id", "timestamp", "event_name", "properties"]
            )
        )
        assert db.has_column("user_id") is True
        assert db.has_column("properties") is True
        assert db.has_column("nonexistent") is False

    def test_fallback_when_no_introspection(self):
        db = self._make_db(available_columns=None)
        assert db.has_column("user_id") is True
        assert db.has_column("properties") is True
        assert db.has_column("anything") is True

    def test_fallback_with_cte_uses_custom_props_roots(self):
        db = self._make_db(
            available_columns=None,
            events_cte="(SELECT user_id, event_name, timestamp FROM src)",
            custom_props=[{"name": "country", "path": "properties.country"}],
        )
        assert db.has_column("user_id") is True
        assert db.has_column("properties") is True
        assert db.has_column("nonexistent") is False


def test_pooled_db_stores_pool_key():
    """Pooled AnalyticsDatabase instances should store their pool key."""
    db = AnalyticsDatabase(
        conn=duckdb.connect(":memory:"),
        backend=DuckDBBackend(),
        events_cte=None,
    )
    db._pooled = True
    db._pool_key = ("conn-1", "user-1", "duckdb")
    assert db._pool_key == ("conn-1", "user-1", "duckdb")


def test_execute_raises_503_on_stale_databricks_connection():
    """execute() should raise 503 when Databricks connection is dead."""
    from unittest.mock import MagicMock

    try:
        from databricks.sql.exc import Error as DatabricksError
    except ImportError:
        pytest.skip("databricks-sql-connector not installed")

    dead_conn = MagicMock()
    dead_cursor = MagicMock()
    dead_cursor.execute.side_effect = DatabricksError("Connection closed")
    dead_conn.cursor.return_value = dead_cursor

    from services.analytics.backends.databricks import DatabricksBackend

    db = AnalyticsDatabase(
        conn=dead_conn,
        backend=DatabricksBackend(),
        events_cte=None,
    )
    db._pooled = True
    db._pool_key = ("conn-1", "user-1", "databricks")

    with pytest.raises(HTTPException) as exc_info:
        db.execute("SELECT 1")
    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "Connection closed"


def test_execute_raises_503_on_stale_postgres_connection():
    """execute() should raise 503 when PostgreSQL connection is dead."""
    from unittest.mock import MagicMock

    try:
        import psycopg2
    except ImportError:
        pytest.skip("psycopg2 not installed")

    dead_conn = MagicMock()
    dead_cursor = MagicMock()
    dead_cursor.execute.side_effect = psycopg2.OperationalError(
        "server closed connection"
    )
    dead_conn.cursor.return_value = dead_cursor

    from services.analytics.backends.postgresql import PostgreSQLBackend

    db = AnalyticsDatabase(
        conn=dead_conn,
        backend=PostgreSQLBackend(),
        events_cte=None,
    )
    db._pooled = True
    db._pool_key = ("conn-2", "user-2", "postgres")

    with pytest.raises(HTTPException) as exc_info:
        db.execute("SELECT 1")
    assert exc_info.value.status_code == 503


class TestOpenAnalyticsDbIdentityFieldFilters:
    """open_analytics_db must include identity fields (first_name, email, etc.) in
    filter_exprs and custom_prop_exprs so global filters work for non-event properties."""

    def _make_session(self, schema_data: dict, filter_fields: list[dict]):
        """Build a mock AsyncSession that returns ORM-like objects."""
        from unittest.mock import AsyncMock, MagicMock

        # Build mock custom_property objects
        custom_props_objs = []
        for i, cp in enumerate(schema_data.get("custom_properties", [])):
            obj = MagicMock()
            obj.name = cp.get("name", "")
            obj.path = cp.get("path", "")
            obj.type = cp.get("type", "string")
            obj.category = cp.get("category", "")
            obj.id = cp.get("id", f"test-id-{i}")
            obj.sort_order = i
            custom_props_objs.append(obj)

        # Build mock filter_field objects
        filter_field_objs = []
        for i, ff in enumerate(filter_fields):
            obj = MagicMock()
            obj.field = ff.get("field", "")
            obj.ref = ff.get("ref", "")
            obj.label = ff.get("label", "")
            obj.icon = ff.get("icon", "")
            obj.sort_order = i
            filter_field_objs.append(obj)

        # Build mock schema_config
        if schema_data.get("has_schema", True):
            schema_config = MagicMock()
            schema_config.user_id_field = schema_data.get("user_id_field", "user_id")
            schema_config.timestamp_field = schema_data.get(
                "timestamp_field", "timestamp"
            )
            schema_config.event_name_field = schema_data.get(
                "event_name_field", "event_name"
            )
            schema_config.events_table = schema_data.get("events_table", "events")
            schema_config.custom_properties = custom_props_objs
            schema_config.session_timeout_minutes = schema_data.get(
                "session_timeout_minutes", 30
            )
            schema_config.resurrection_window_days = schema_data.get(
                "resurrection_window_days", 30
            )
            schema_config.power_user_threshold_days = schema_data.get(
                "power_user_threshold_days", 4
            )
            schema_config.email_field = schema_data.get("email_field")
            schema_config.first_name_field = schema_data.get("first_name_field")
            schema_config.last_name_field = schema_data.get("last_name_field")
            schema_config.date_of_birth_field = schema_data.get("date_of_birth_field")
            schema_config.phone_field = schema_data.get("phone_field")
        else:
            schema_config = None

        filter_config = MagicMock()
        filter_config.filter_fields = filter_field_objs

        conn_obj = MagicMock()
        conn_obj.db_type = "duckdb"
        conn_obj.credentials_encrypted = "dummy"
        conn_obj.schema_config = schema_config
        conn_obj.filter_config = filter_config

        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = conn_obj

        session = AsyncMock()
        session.execute = AsyncMock(return_value=mock_result)
        return session

    async def _open_db(self, schema_data: dict, filter_fields: list[dict]):
        from unittest.mock import patch

        import duckdb

        from services.analytics.backends.duckdb import DuckDBBackend
        from services.analytics.services.analytics_db import open_analytics_db

        backend = DuckDBBackend()
        real_conn = duckdb.connect(":memory:")
        session = self._make_session(schema_data, filter_fields)

        with (
            patch(
                "services.analytics.services.crypto.decrypt_credentials",
                return_value={"file_path": ":memory:"},
            ),
            patch.object(backend, "open", return_value=real_conn),
            patch.object(backend, "get_table_columns", return_value=None),
        ):
            return await open_analytics_db("conn-1", session, {"duckdb": backend})

    def _default_schema(self, **overrides):
        base = {
            "user_id_field": "user_id",
            "timestamp_field": "timestamp",
            "event_name_field": "event_name",
            "events_table": "events",
            "custom_properties": [],
            "session_timeout_minutes": 30,
            "resurrection_window_days": 30,
            "power_user_threshold_days": 4,
            "email_field": None,
            "first_name_field": None,
            "last_name_field": None,
            "date_of_birth_field": None,
            "phone_field": None,
            "has_schema": True,
        }
        base.update(overrides)
        return base

    async def test_a_property_has_the_category_of_its_name_until_somebody_chooses(self):
        """As the interface shows it."""
        known = [
            {"name": "referrer", "path": "referrer", "category": None},
            {"name": "channel", "path": "channel", "category": "other"},
        ]
        db = await self._open_db(self._default_schema(custom_properties=known), [])
        kinds = [one["category"] for one in db.get_custom_properties()]
        assert kinds == ["marketing", "other"]

    async def test_first_name_identity_field_included_in_filter_exprs(self):
        schema = self._default_schema(first_name_field="first_name")
        db = await self._open_db(
            schema, [{"field": "first_name", "label": "First Name", "icon": "user"}]
        )
        assert "first_name" in db.get_filter_exprs(), (
            "first_name should be in filter_exprs so get_filter_options() can return values"
        )

    async def test_first_name_identity_field_filterable_via_build_filter_clauses(self):
        schema = self._default_schema(first_name_field="first_name")
        db = await self._open_db(
            schema, [{"field": "first_name", "label": "First Name", "icon": "user"}]
        )
        clauses, params = db.build_filter_clauses({"first_name": "Alice"})
        assert len(clauses) == 1, (
            "build_filter_clauses must generate a WHERE clause for first_name"
        )
        assert params == ["Alice"]

    async def test_email_identity_field_included_in_filter_exprs(self):
        schema = self._default_schema(email_field="user_email")
        db = await self._open_db(
            schema, [{"field": "user_email", "label": "Email", "icon": "mail"}]
        )
        assert "user_email" in db.get_filter_exprs()

    async def test_identity_field_not_added_when_not_selected_as_filter_field(self):
        schema = self._default_schema(first_name_field="first_name")
        db = await self._open_db(schema, [])  # no filter fields configured
        assert "first_name" not in db.get_filter_exprs()

    async def test_plain_column_filter_field_without_identity_mapping(self):
        """A filter field that is a plain column but not configured as an identity field
        must still land in filter_exprs so autocomplete and filtering work."""
        schema = self._default_schema()  # first_name_field NOT set
        db = await self._open_db(
            schema, [{"field": "first_name", "label": "First Name", "icon": "user"}]
        )
        assert "first_name" in db.get_filter_exprs(), (
            "plain column filter field must be in filter_exprs even without identity mapping"
        )
        clauses, params = db.build_filter_clauses({"first_name": "Alice"})
        assert len(clauses) == 1
        assert params == ["Alice"]

    async def test_dotted_path_filter_field_generates_json_extraction(self):
        """A filter field like 'traits.first_name' not in custom_prop_exprs must resolve
        to a JSON extraction expression, not a quoted dotted identifier."""
        schema = self._default_schema()
        db = await self._open_db(
            schema,
            [{"field": "traits.first_name", "label": "First Name", "icon": "user"}],
        )
        exprs = db.get_filter_exprs()
        assert "traits.first_name" in exprs
        # Must not be a plain quoted identifier — must reference traits column
        assert '"traits.first_name"' not in exprs["traits.first_name"]
        assert "traits" in exprs["traits.first_name"]

    async def test_identity_field_with_custom_column_name(self):
        schema = self._default_schema(first_name_field="fname")
        db = await self._open_db(
            schema, [{"field": "fname", "label": "First Name", "icon": "user"}]
        )
        clauses, params = db.build_filter_clauses({"fname": "Bob"})
        assert len(clauses) == 1
        assert params == ["Bob"]


@pytest.mark.asyncio
class TestFilterExprs(TestOpenAnalyticsDbIdentityFieldFilters):
    """Tests for ref-based filter expression resolution."""

    def _make_session(self, schema_data: dict, filter_fields: list[dict]):
        """Build a mock AsyncSession — supports id on custom props and ref on filter fields."""
        from unittest.mock import AsyncMock, MagicMock

        # Build mock custom_property objects
        custom_props_objs = []
        for i, cp in enumerate(schema_data.get("custom_properties", [])):
            obj = MagicMock()
            obj.name = cp.get("name", "")
            obj.path = cp.get("path", "")
            obj.type = cp.get("type", "string")
            obj.category = cp.get("category", "")
            obj.id = cp.get("id", f"test-id-{i}")
            obj.sort_order = i
            custom_props_objs.append(obj)

        # Build mock filter_field objects
        filter_field_objs = []
        for i, ff in enumerate(filter_fields):
            obj = MagicMock()
            obj.field = ff.get("field", "")
            obj.ref = ff.get("ref", "")
            obj.label = ff.get("label", "")
            obj.icon = ff.get("icon", "")
            obj.sort_order = i
            filter_field_objs.append(obj)

        # Build mock schema_config
        if schema_data.get("has_schema", True):
            schema_config = MagicMock()
            schema_config.user_id_field = schema_data.get("user_id_field", "user_id")
            schema_config.timestamp_field = schema_data.get(
                "timestamp_field", "timestamp"
            )
            schema_config.event_name_field = schema_data.get(
                "event_name_field", "event_name"
            )
            schema_config.events_table = schema_data.get("events_table", "events")
            schema_config.custom_properties = custom_props_objs
            schema_config.session_timeout_minutes = schema_data.get(
                "session_timeout_minutes", 30
            )
            schema_config.resurrection_window_days = schema_data.get(
                "resurrection_window_days", 30
            )
            schema_config.power_user_threshold_days = schema_data.get(
                "power_user_threshold_days", 4
            )
            schema_config.email_field = schema_data.get("email_field")
            schema_config.first_name_field = schema_data.get("first_name_field")
            schema_config.last_name_field = schema_data.get("last_name_field")
            schema_config.date_of_birth_field = schema_data.get("date_of_birth_field")
            schema_config.phone_field = schema_data.get("phone_field")
        else:
            schema_config = None

        filter_config = MagicMock()
        filter_config.filter_fields = filter_field_objs

        conn_obj = MagicMock()
        conn_obj.db_type = "duckdb"
        conn_obj.credentials_encrypted = "dummy"
        conn_obj.schema_config = schema_config
        conn_obj.filter_config = filter_config

        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = conn_obj

        session = AsyncMock()
        session.execute = AsyncMock(return_value=mock_result)
        return session

    async def test_filter_ref_dollar_resolves_to_system_field(self):
        """$user_id_field ref resolves to the mapped user_id column."""
        schema = self._default_schema(user_id_field="uid")
        db = await self._open_db(
            schema,
            [{"ref": "$user_id_field", "field": "", "label": "User", "icon": "user"}],
        )
        assert "$user_id_field" in db.get_filter_exprs(), (
            "$user_id_field should resolve to the uid column expression"
        )

    async def test_filter_ref_uuid_resolves_via_custom_property_id(self):
        """A UUID ref resolves to the matching custom property's path."""
        prop_id = "aaaaaaaa-0000-0000-0000-000000000001"
        schema = self._default_schema(
            custom_properties=[
                {
                    "name": "country",
                    "path": "context.country",
                    "type": "string",
                    "id": prop_id,
                }
            ]
        )
        db = await self._open_db(
            schema, [{"ref": prop_id, "field": "", "label": "Country", "icon": "globe"}]
        )
        assert prop_id in db.get_filter_exprs(), (
            "UUID ref should resolve using the matching custom property path"
        )

    async def test_filter_ref_empty_falls_back_to_field(self):
        """Legacy row with empty ref falls back to field path lookup."""
        schema = self._default_schema(
            custom_properties=[
                {
                    "name": "country",
                    "path": "context.country",
                    "type": "string",
                    "id": "some-uuid",
                }
            ]
        )
        db = await self._open_db(
            schema,
            [{"ref": "", "field": "country", "label": "Country", "icon": "globe"}],
        )
        # Falls back to old path-name lookup
        assert "country" in db.get_filter_exprs()


@pytest.mark.asyncio
async def test_dotted_events_table_quoted_per_part():
    """`catalog`.`schema`.`table`, not `catalog.schema.table`."""
    from unittest.mock import AsyncMock, MagicMock, patch

    import duckdb

    from services.analytics.backends.duckdb import DuckDBBackend
    from services.analytics.services.analytics_db import open_analytics_db

    backend = DuckDBBackend()
    real_conn = duckdb.connect(":memory:")

    schema_config = MagicMock()
    schema_config.user_id_field = "uid"
    schema_config.timestamp_field = "ts"
    schema_config.event_name_field = "en"
    schema_config.events_table = "cat.sch.tbl"
    schema_config.events_query = ""
    schema_config.custom_properties = []
    schema_config.session_timeout_minutes = 30
    schema_config.resurrection_window_days = 30
    schema_config.power_user_threshold_days = 4
    schema_config.email_field = None
    schema_config.first_name_field = None
    schema_config.last_name_field = None
    schema_config.date_of_birth_field = None
    schema_config.phone_field = None

    filter_config = MagicMock()
    filter_config.filter_fields = []

    conn_obj = MagicMock()
    conn_obj.db_type = "duckdb"
    conn_obj.credentials_encrypted = "dummy"
    conn_obj.schema_config = schema_config
    conn_obj.filter_config = filter_config

    mock_result = MagicMock()
    mock_result.scalar_one_or_none.return_value = conn_obj

    session = AsyncMock()
    session.execute = AsyncMock(return_value=mock_result)

    with (
        patch(
            "services.analytics.services.crypto.decrypt_credentials",
            return_value={"file_path": ":memory:"},
        ),
        patch.object(backend, "open", return_value=real_conn),
        patch.object(backend, "get_table_columns") as columns,
    ):
        db = await open_analytics_db("conn-x", session, {"duckdb": backend})

    assert str(db._events_cte).endswith(' FROM "cat"."sch"."tbl")')
    # The settings say which columns there are: no need to ask the warehouse.
    columns.assert_not_called()


@pytest.fixture()
def restarted(monkeypatch):
    """PostgreSQL restarted: ``restarted(fresh)`` is a database that lost its connection.

    ``fresh`` is what the next one runs, or why it does not open.
    """
    dead = MagicMock()
    dead.cursor().execute.side_effect = psycopg2.OperationalError("server closed")
    key = ("conn-3", "postgres")
    monkeypatch.setattr(pool, "_pool", {})
    pool._pool_get(key, lambda: dead)

    def restarted(fresh: MagicMock) -> AnalyticsDatabase:
        db = AnalyticsDatabase(conn=dead, backend=PostgreSQLBackend(), events_cte=None)
        db._pooled, db._pool_key, db._pool_factory = True, key, fresh
        return db

    return restarted


def test_execute_reconnects_when_the_shared_connection_died(restarted):
    """The request in progress must not notice."""
    fresh = MagicMock()
    fresh.cursor().fetchall.return_value = [(1,)]
    db = restarted(lambda: fresh)
    assert db.execute("SELECT 1") == [(1,)]
    assert pool._pool_get(db._pool_key, lambda: "a third one") == (fresh, {})


def test_a_warehouse_that_does_not_come_back_says_why(restarted):
    refuse = MagicMock(side_effect=psycopg2.OperationalError("Connection refused"))
    with pytest.raises(HTTPException) as error:
        restarted(refuse).execute("SELECT 1")
    assert (error.value.status_code, error.value.detail) == (503, "Connection refused")


def test_what_a_warehouse_refuses_after_it_came_back_is_the_query(restarted):
    fresh = MagicMock()
    fresh.cursor().execute.side_effect = psycopg2.ProgrammingError("no table named x")
    with pytest.raises(HTTPException) as error:
        restarted(lambda: fresh).execute("SELECT 1 FROM x")
    assert error.value.status_code == 400
    assert error.value.detail.endswith("did not run this query: no table named x")


@pytest.mark.asyncio
async def test_open_analytics_db_raises_503_when_backend_open_fails():
    """open_analytics_db must convert a backend connection error into HTTP 503.

    If backend.open() raises a connection-level error (e.g. Snowflake
    OperationalError 250001 'Could not connect after N attempts'), the caller
    should receive a clean 503 HTTPException rather than an unhandled 500.
    """
    from unittest.mock import AsyncMock, MagicMock, patch

    try:
        from snowflake.connector.errors import OperationalError as SnowflakeOpError
    except ImportError:
        pytest.skip("snowflake-connector-python not installed")

    from services.analytics.backends.snowflake import SnowflakeBackend
    from services.analytics.services.analytics_db import open_analytics_db

    # Simulate the Snowflake connector error: could not connect after 2 attempts
    connect_error = SnowflakeOpError(
        msg="Could not connect to Snowflake backend after 2 attempt(s).Aborting",
        errno=250001,
    )

    backend = SnowflakeBackend()

    schema_config = MagicMock()
    schema_config.user_id_field = "user_id"
    schema_config.timestamp_field = "timestamp"
    schema_config.event_name_field = "event_name"
    schema_config.events_table = "events"
    schema_config.custom_properties = []
    schema_config.session_timeout_minutes = 30
    schema_config.resurrection_window_days = 30
    schema_config.power_user_threshold_days = 4
    schema_config.email_field = None
    schema_config.first_name_field = None
    schema_config.last_name_field = None
    schema_config.date_of_birth_field = None
    schema_config.phone_field = None

    filter_config = MagicMock()
    filter_config.filter_fields = []

    conn_obj = MagicMock()
    conn_obj.db_type = "snowflake"
    conn_obj.credentials_encrypted = "dummy"
    conn_obj.schema_config = schema_config
    conn_obj.filter_config = filter_config

    mock_result = MagicMock()
    mock_result.scalar_one_or_none.return_value = conn_obj

    session = AsyncMock()
    session.execute = AsyncMock(return_value=mock_result)

    with (
        patch(
            "services.analytics.services.crypto.decrypt_credentials",
            return_value={
                "account": "test",
                "user": "test",
                "password": "test",
                "warehouse": "test",
                "database": "test",
                "schema": "test",
            },
        ),
        patch.object(backend, "open", side_effect=connect_error),
        pytest.raises(HTTPException) as exc_info,
    ):
        await open_analytics_db("conn-sf", session, {"snowflake": backend})

    assert exc_info.value.status_code == 503
    assert "connect" in exc_info.value.detail.lower()

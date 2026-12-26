"""An imitation of a Databricks workspace, on DuckDB.

sqlglot translates the SQL. What it does not do is here: the commands, the lists of
Unity Catalog, and some of what Databricks refuses while DuckDB accepts it. It shows
that stratif.io and its SQL hold together, and not that Databricks takes this SQL.
"""

from __future__ import annotations

import base64
import io
import json
import re
import threading
import urllib.request
from collections.abc import Callable, Iterator, Sequence
from datetime import UTC, datetime
from email.message import Message
from functools import cache
from typing import Any
from urllib.error import HTTPError

import duckdb
import pytest
import sqlglot
from databricks import sql as dbsql
from databricks.sql.exc import DatabaseError, RequestError, ServerOperationError
from databricks.sql.types import Row
from sqlglot import exp
from sqlglot.errors import SqlglotError

HOST = "imitation.cloud.databricks.com"
HTTP_PATH = "/sql/1.0/warehouses/imitation"
TOKEN = "dapi-imitation"
CLIENT_ID = "11111111-2222-3333-4444-555555555555"
CLIENT_SECRET = "dose-imitation"

# As in the settings of a workspace whose owner lives far from Greenwich.
TIMEZONE = "America/Los_Angeles"

# In DuckDB, under the names that the translation gives them.
MACROS = """
    CREATE TEMP MACRO seconds_of(moment) AS
        CAST(FLOOR(EPOCH(CAST(moment AS TIMESTAMPTZ))) AS BIGINT);
    CREATE TEMP MACRO moment_of(seconds) AS TO_TIMESTAMP(CAST(seconds AS DOUBLE));
"""

# https://docs.databricks.com/aws/en/sql/language-manual/information-schema/columns
COLUMNS = """
    CREATE OR REPLACE TEMP TABLE described_columns (table_catalog TEXT,
        table_schema TEXT, table_name TEXT, column_name TEXT, ordinal_position INT,
        data_type TEXT, full_data_type TEXT)
"""


class Workspace:
    """What every connection shares: the catalogs, and their tables."""

    def __init__(self) -> None:
        self._db = duckdb.connect(":memory:")
        for catalog in ("workspace", "samples"):
            self._db.execute(f"ATTACH ':memory:' AS {catalog}")
        self.create_schema('workspace."default"')

    def create_schema(self, name: str) -> None:
        self._db.execute(f"CREATE SCHEMA {name}")

    def patch(self, patched: pytest.MonkeyPatch) -> None:
        """Only for ``HOST``: the same run can also reach a real workspace."""
        connect, urlopen = dbsql.connect, urllib.request.urlopen

        def connected(server_hostname: str, **asked: Any) -> Any:
            to = self.connect if server_hostname == HOST else connect
            return to(server_hostname=server_hostname, **asked)

        def opened(request: Any, *args: Any, **kwargs: Any) -> Any:
            if getattr(request, "host", None) == HOST:
                return _token_for(request)
            return urlopen(request, *args, **kwargs)

        patched.setattr(dbsql, "connect", connected)
        patched.setattr(urllib.request, "urlopen", opened)

    def connect(
        self,
        server_hostname: str,
        http_path: str,
        access_token: str,
        *,
        catalog: str | None = None,
        schema: str | None = None,
        session_configuration: dict[str, str] | None = None,
    ) -> _Connection:
        """Without a catalog or a schema, those that the workspace starts with."""
        if (server_hostname, http_path, access_token) != (HOST, HTTP_PATH, TOKEN):
            raise RequestError("Error during request to server: Invalid access token.")
        zone = (session_configuration or {}).get("TIMEZONE", TIMEZONE)
        connection = _Connection(self._db.cursor(), zone)
        connection.go_to(
            "workspace" if catalog is None else catalog,
            "default" if schema is None else schema,
        )
        return connection


def _token_for(request: urllib.request.Request) -> io.BytesIO:
    """A service principal gives its secret, and gets a token for an hour.

    https://docs.databricks.com/aws/en/dev-tools/auth/oauth-m2m
    """
    url = f"https://{HOST}/oidc/v1/token"
    asked = (request.full_url, request.get_method(), request.data)
    assert asked == (url, "POST", b"grant_type=client_credentials&scope=sql")
    pair = base64.b64encode(f"{CLIENT_ID}:{CLIENT_SECRET}".encode()).decode()
    if request.get_header("Authorization") != f"Basic {pair}":
        why = {"error_description": "Client authentication failed"}
        body = io.BytesIO(json.dumps({"error": "invalid_client", **why}).encode())
        raise HTTPError(url, 401, "Unauthorized", Message(), body)
    answer = {"access_token": TOKEN, "token_type": "Bearer", "expires_in": 3600}
    return io.BytesIO(json.dumps(answer).encode())


class _Connection:
    def __init__(self, db: duckdb.DuckDBPyConnection, timezone: str) -> None:
        self._db = db
        self._lock = threading.Lock()
        self._db.execute(f"SET TimeZone = '{timezone}'")
        self._db.execute(MACROS)

    def go_to(self, catalog: str, schema: str) -> None:
        try:
            self._db.execute(f'USE "{catalog}"."{schema}"')
        except duckdb.Error as missing:
            name = f"`{catalog}`.`{schema}`"
            raise DatabaseError(f"[SCHEMA_NOT_FOUND] {name} not found") from missing

    def cursor(self) -> _Cursor:
        return _Cursor(self._db, self._lock)

    def close(self) -> None:
        self._db.close()

    def __enter__(self) -> _Connection:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()


class _Cursor:
    def __init__(self, db: duckdb.DuckDBPyConnection, lock: threading.Lock) -> None:
        self._db = db
        self._lock = lock  # the pages of a connection share it
        self.description: list[tuple] | None = None
        self._rows: Iterator[Row] = iter(())

    def execute(self, operation: str, parameters: dict | None = None) -> _Cursor:
        with self._lock:
            try:
                self._run(operation, parameters or {})
            except (duckdb.Error, SqlglotError, Refused) as error:
                raise ServerOperationError(str(error)) from error
        return self

    def _run(self, operation: str, parameters: dict) -> None:
        # https://github.com/databricks/databricks-sql-python/blob/main/docs/parameters.md
        if len(parameters) > 255:
            raise Refused("[BAD_REQUEST] Too many parameters")
        # The format of a moment is yyyy-MM-dd'T'HH:mm:ss[.SSS][XXX], or else it is null.
        # https://docs.databricks.com/aws/en/sql/language-manual/functions/from_json
        if "from_json" in operation and re.search(r"T[\d:]{8}\.\d{4}", str(parameters)):
            raise Refused("[CAST_INVALID_INPUT] A moment has more than 3 decimals")
        for command, answer in _COMMANDS.items():
            if said := re.fullmatch(command, operation.strip(), re.IGNORECASE):
                names, rows = answer(self._db, *said.groups())
                return self._answer([(name, "string") for name in names], rows)
        if "information_schema" in operation.lower():
            self._list_columns()
        found = self._db.execute(translated(operation), parameters)
        described = [(name, _simple(kind)) for name, kind, *_ in found.description]
        return self._answer(described, found.fetchall())

    def _answer(self, described: list[tuple], rows: Sequence[tuple]) -> None:
        self.description = [
            (*column, None, None, None, None, None) for column in described
        ]
        row = Row(*(name for name, _ in described))
        self._rows = iter([row(*map(_value, values)) for values in rows])

    def _list_columns(self) -> None:
        self._db.execute(COLUMNS)
        rows = self._db.execute(
            "SELECT database_name, schema_name, table_name, column_name, column_index, "
            "data_type FROM duckdb_columns() WHERE NOT internal"
        ).fetchall()
        for *where, kind in rows:
            # As the API of Unity Catalog names the types.
            simple = _simple(kind).upper().replace("BIGINT", "LONG")
            self._db.execute(
                "INSERT INTO described_columns VALUES (?, ?, ?, ?, ?, ?, ?)",
                [*where, simple, _type(kind)],
            )

    def fetchall(self) -> list[Row]:
        return list(self._rows)

    def fetchone(self) -> Row | None:
        return next(self._rows, None)

    def close(self) -> None:
        pass

    def __enter__(self) -> _Cursor:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()


def _value(value: Any) -> Any:
    """With pyarrow, the connector gives moments that know their time zone."""
    return value.astimezone(UTC) if isinstance(value, datetime) else value


# ── The commands ─────────────────────────────────────────────────────────────


def _show_catalogs(db: duckdb.DuckDBPyConnection) -> tuple[list[str], list[tuple]]:
    sql = "SELECT database_name FROM duckdb_databases() WHERE NOT internal ORDER BY 1"
    names = [row for row in db.execute(sql).fetchall() if row[0] != "memory"]
    return ["catalog"], names


def _show_schemas(
    db: duckdb.DuckDBPyConnection, catalog: str
) -> tuple[list[str], list[tuple]]:
    sql = (
        "SELECT schema_name FROM duckdb_schemas() WHERE database_name = ? "
        "AND (NOT internal OR schema_name = 'information_schema') ORDER BY 1"
    )
    return ["databaseName"], db.execute(sql, [_name(catalog)]).fetchall()


def _show_tables(
    db: duckdb.DuckDBPyConnection, schema: str
) -> tuple[list[str], list[tuple]]:
    """Without the views, of which the reference says nothing.

    https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-aux-show-tables
    """
    catalog, _, name = ".".join(_parts(schema)).rpartition(".")
    sql = (
        "SELECT table_schema, table_name, false FROM information_schema.tables "
        "WHERE table_catalog = ? AND table_schema = ? AND table_type = 'BASE TABLE' "
        "ORDER BY 2"
    )
    here = db.execute("SELECT current_database()").fetchall()[0][0]
    rows = db.execute(sql, [catalog or here, name]).fetchall()
    return ["database", "tableName", "isTemporary"], rows


def _describe(
    db: duckdb.DuckDBPyConnection, table: str
) -> tuple[list[str], list[tuple]]:
    name = ".".join(f'"{part}"' for part in _parts(table))
    rows = db.execute(f"DESCRIBE {name}").fetchall()
    columns = [(column, _type(kind), None) for column, kind, *_ in rows]
    return ["col_name", "data_type", "comment"], columns


_NAMES = r"((?:`[^`]+`|\w+)(?:\.(?:`[^`]+`|\w+))*)"
_COMMANDS: dict[str, Callable] = {
    r"SHOW CATALOGS": _show_catalogs,
    rf"SHOW SCHEMAS IN {_NAMES}": _show_schemas,
    rf"SHOW TABLES IN {_NAMES}": _show_tables,
    rf"DESCRIBE (?:TABLE )?{_NAMES}": _describe,
}


def _parts(names: str) -> list[str]:
    return [part.strip("`") for part in re.findall(r"`[^`]+`|\w+", names)]


def _name(quoted: str) -> str:
    return _parts(quoted)[0]


# ── The SQL ──────────────────────────────────────────────────────────────────


class Refused(Exception):
    """What Databricks does not accept, although DuckDB would."""


@cache
def translated(sql: str) -> str:
    if re.search(r"\bVARCHAR\b(?!\s*\()", sql.upper()):
        raise Refused("[DATATYPE_MISSING_SIZE] VARCHAR requires a length parameter")
    tree = sqlglot.parse_one(sql, read="databricks").transform(_in_duckdb)
    return tree.sql("duckdb")


def _in_duckdb(node: exp.Expr) -> exp.Expr:
    match node:
        case exp.StrToUnix():
            return exp.func("seconds_of", node.this)
        case exp.Anonymous(name="timestamp_seconds"):
            return exp.func("moment_of", *node.expressions)
        case exp.Anonymous(name=name) if name not in ("seconds_of", "moment_of"):
            raise Refused(f"[UNRESOLVED_ROUTINE] Cannot resolve routine `{name}`")
        case exp.DateAdd() | exp.TsOrDsAdd():
            days = exp.cast(node.expression, "INT")
            return exp.paren(exp.cast(node.this, "DATE") + days)
        case exp.DayOfWeek():
            # From 1 for Sunday, and not from 0. Built again, it would come back here.
            return exp.paren(
                exp.func("date_part", exp.Literal.string("dow"), node.this) + 1
            )
        case exp.JSONExtract(args={"variant_extract": True}):
            # ``props:['plan']`` gives a text, and not a JSON between quotes.
            return exp.JSONExtractScalar(this=node.this, expression=node.expression)
        case exp.FromJson():
            columns = f"STRUCT<{node.expression.name}>"
            kind = exp.DataType.build(columns, dialect="databricks")
            return exp.cast(exp.cast(node.this, "JSON"), kind)
        case exp.Table(this=exp.Inline(this=rows)):
            rows = rows.transform(_in_duckdb).sql("duckdb")
            columns = f"UNNEST({rows}, max_depth := 2)"
            return exp.select(columns, dialect="duckdb").subquery()
        case exp.DataType(this=exp.DataType.Type.VARIANT):
            return exp.DataType.build("JSON")
        case exp.CurrentCatalog():
            return exp.func("current_database")
        case exp.CurrentDatabase():
            return exp.func("current_schema")
        case exp.Table(db="information_schema") if node.catalog != "system":
            return _of_one_catalog(node)
    return node


def _of_one_catalog(table: exp.Table) -> exp.Expr:
    """Each catalog has its own lists, where DuckDB has one for all of them."""
    name, is_link = table.name, table.name == "referential_constraints"
    whole = f"system.information_schema.{name}"
    rows = exp.select("*").from_("described_columns" if name == "columns" else whole)
    catalog = f"'{table.catalog}'" if table.catalog else "CURRENT_DATABASE()"
    here = f"{'constraint' if is_link else 'table'}_catalog = {catalog}"
    return rows.where(here, dialect="duckdb").subquery(table.alias_or_name)


def _type(kind: object) -> str:
    """A type of DuckDB, as Databricks describes it: ``struct<a:string,b:bigint>``."""
    name = exp.DataType.build(str(kind), dialect="duckdb").sql("databricks").lower()
    return name.replace(": ", ":").replace(", ", ",").replace("json", "variant")


def _simple(kind: object) -> str:
    return re.split(r"[<(]", _type(kind))[0]

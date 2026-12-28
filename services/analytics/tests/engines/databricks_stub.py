"""An imitation of a Databricks workspace, for its real driver.

DuckDB answers the queries, through the same messages as Databricks: Thrift, over HTTP.
sqlglot translates the SQL. What it does not do is here: the commands, the lists of
Unity Catalog, and some of what Databricks refuses while DuckDB accepts it. It shows
that stratif.io, the driver and our SQL hold together, and not that Databricks takes
this SQL.
"""

from __future__ import annotations

import base64
import contextlib
import io
import json
import re
import threading
import urllib.request
import uuid
from collections.abc import Callable, Generator
from datetime import datetime
from email.message import Message
from functools import cache, partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.error import HTTPError

import duckdb
import pytest
import sqlglot
from databricks import sql as dbsql
from databricks.sql.thrift_api.TCLIService import TCLIService, ttypes
from sqlglot import exp
from sqlglot.errors import SqlglotError
from thrift.protocol.TBinaryProtocol import TBinaryProtocol
from thrift.transport.TTransport import TMemoryBuffer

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
    CREATE TEMP MACRO divided(number, divisor) AS CASE
        WHEN divisor = 0 THEN error('[DIVIDE_BY_ZERO] Division by zero')
        ELSE number / divisor END;
    CREATE TEMP MACRO is_object(value) AS
        typeof(value) = 'JSON' AND COALESCE(json_type(to_json(value)) = 'OBJECT', false);
    CREATE TEMP MACRO try_text_of(value) AS CASE
        WHEN typeof(value) <> 'JSON' THEN CAST(value AS VARCHAR)
        WHEN NOT is_object(value) THEN to_json(value) ->> '$' END;
    CREATE TEMP MACRO text_of(value) AS CASE
        WHEN is_object(value) THEN error('[INVALID_VARIANT_CAST] OBJECT to STRING')
        ELSE try_text_of(value) END;
"""

# https://docs.databricks.com/aws/en/sql/language-manual/information-schema/columns
COLUMNS = """
    CREATE OR REPLACE TEMP TABLE described_columns (table_catalog TEXT,
        table_schema TEXT, table_name TEXT, column_name TEXT, ordinal_position INT,
        data_type TEXT, full_data_type TEXT)
"""


class Workspace:
    """The catalogs and their tables, and the warehouse that answers the driver."""

    def __init__(self) -> None:
        self.credentials = {
            "host": HOST,
            "http_path": HTTP_PATH,
            "token": TOKEN,
            "schema": "default",
        }
        self._db = duckdb.connect(":memory:")
        self._sessions: dict[bytes, _Session] = {}
        for catalog in ("workspace", "samples"):
            self._db.execute(f"ATTACH ':memory:' AS {catalog}")
        self.create_schema('workspace."default"')

    def create_schema(self, name: str) -> None:
        self._db.execute(f"CREATE SCHEMA {name}")

    def forget(self, session: bytes) -> None:
        """As when the warehouse stops."""
        del self._sessions[session]

    @contextlib.contextmanager
    def open(self) -> Generator[Workspace]:
        """For the time of the block. The same run can also reach a real workspace."""
        answers = partial(_Request, TCLIService.Processor(self))
        with (
            ThreadingHTTPServer(("127.0.0.1", 0), answers) as server,
            pytest.MonkeyPatch.context() as patched,
        ):
            threading.Thread(target=server.serve_forever, daemon=True).start()
            connect, urlopen = dbsql.connect, urllib.request.urlopen

            def connected(server_hostname: str, http_path: str, **asked: Any) -> Any:
                if server_hostname == HOST:
                    here = f"http://127.0.0.1:{server.server_port}{http_path}"
                    settings = {
                        "_connection_uri": here,
                        "enable_telemetry": False,
                        # Once the block is over, nobody answers any more.
                        "_retry_stop_after_attempts_count": 1,
                    }
                    # Of two imitations, the last one that was opened answers.
                    asked = settings | asked
                return connect(server_hostname, http_path, **asked)

            def opened(request: Any, *args: Any, **kwargs: Any) -> Any:
                if getattr(request, "host", None) == HOST:
                    return _token_for(request)
                return urlopen(request, *args, **kwargs)

            patched.setattr(dbsql, "connect", connected)
            patched.setattr(urllib.request, "urlopen", opened)
            yield self
            server.shutdown()

    # The three messages that the driver sends. Thrift writes them without their types.

    def OpenSession(self, asked: Any) -> ttypes.TOpenSessionResp:
        """Without a catalog or a schema, those that the workspace starts with."""
        place = asked.initialNamespace or ttypes.TNamespace()
        catalog = "workspace" if place.catalogName is None else place.catalogName
        schema = "default" if place.schemaName is None else place.schemaName
        zone = asked.configuration.get("TIMEZONE", TIMEZONE)
        known = {"serverProtocolVersion": PROTOCOL, "canUseMultipleCatalogs": True}
        try:
            session = _Session(self._db.cursor(), zone, catalog, schema)
        except Refused as missing:
            return ttypes.TOpenSessionResp(status=_error(missing), **known)
        guid = uuid.uuid4().bytes
        self._sessions[guid] = session
        handle = ttypes.TSessionHandle(_identifier(guid))
        return ttypes.TOpenSessionResp(status=OK, sessionHandle=handle, **known)

    def CloseSession(self, asked: Any) -> ttypes.TCloseSessionResp:
        self._sessions.pop(asked.sessionHandle.sessionId.guid, None)
        return ttypes.TCloseSessionResp(status=OK)

    def ExecuteStatement(self, asked: Any) -> ttypes.TExecuteStatementResp:
        session = self._sessions.get(asked.sessionHandle.sessionId.guid)
        if not session:
            gone = Refused("Invalid SessionHandle: SessionHandle [imitation]")
            return ttypes.TExecuteStatementResp(status=_error(gone))
        operation = _identifier(uuid.uuid4().bytes)
        kind = ttypes.TOperationType.EXECUTE_STATEMENT
        return ttypes.TExecuteStatementResp(
            status=OK,
            operationHandle=ttypes.TOperationHandle(operation, kind, True),
            directResults=_results(session, asked),
        )


# The version that has the parameters of a query.
PROTOCOL = ttypes.TProtocolVersion.SPARK_CLI_SERVICE_PROTOCOL_V8
OK = ttypes.TStatus(statusCode=ttypes.TStatusCode.SUCCESS_STATUS)


def _error(why: Exception) -> ttypes.TStatus:
    return ttypes.TStatus(ttypes.TStatusCode.ERROR_STATUS, errorMessage=str(why))


def _identifier(guid: bytes) -> ttypes.THandleIdentifier:
    return ttypes.THandleIdentifier(guid, secret=guid)


class _Request(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # the driver keeps its connection
    wbufsize = -1  # the headers and the body leave together

    def __init__(self, processor: TCLIService.Processor, *args: Any) -> None:
        self._processor = processor
        super().__init__(*args)

    def do_POST(self) -> None:
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if (self.path, self.headers["Authorization"]) != (HTTP_PATH, f"Bearer {TOKEN}"):
            self.send_response(403)
            self.send_header("X-Databricks-Reason-Phrase", "Invalid access token.")
            body = b""
        else:
            answer = TMemoryBuffer()
            asked = TBinaryProtocol(TMemoryBuffer(body))
            self._processor.process(asked, TBinaryProtocol(answer))
            self.send_response(200)
            body = answer.getvalue()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        pass


def _results(session: _Session, asked: Any) -> ttypes.TSparkDirectResults:
    """An answer that is ready comes at once, whole, with what it is made of."""
    state = ttypes.TOperationState
    try:
        described, rows = session.run(asked.statement, asked.parameters or [])
    except (duckdb.Error, SqlglotError, Refused) as error:
        why = {"errorMessage": str(error), "displayMessage": str(error)}
        failed = ttypes.TGetOperationStatusResp(OK, state.ERROR_STATE, **why)
        return ttypes.TSparkDirectResults(operationStatus=failed)
    columns = [[row[at] for row in rows] for at in range(len(described))]
    kinds = [kind for _, kind in described]
    return ttypes.TSparkDirectResults(
        operationStatus=ttypes.TGetOperationStatusResp(OK, state.FINISHED_STATE),
        resultSetMetadata=ttypes.TGetResultSetMetadataResp(
            status=OK,
            schema=ttypes.TTableSchema([_description(*one) for one in described]),
            resultFormat=ttypes.TSparkRowSetType.COLUMN_BASED_SET,
            lz4Compressed=False,
        ),
        resultSet=ttypes.TFetchResultsResp(
            status=OK,
            hasMoreRows=False,
            results=ttypes.TRowSet(0, [], list(map(_values, kinds, columns))),
        ),
        closeOperation=ttypes.TCloseOperationResp(OK),
    )


def _given(parameter: Any) -> Any:
    """A value of the query, in the type that the driver gave to it."""
    read = {"STRING": str, "INT": int, "BIGINT": int, "DOUBLE": float}
    if parameter.type == "VOID":
        return None
    return read[parameter.type](parameter.value.stringValue)


# The types that are not sent as a text: where they are, and what stands for a NULL.
NUMBERS = {
    "boolean": ("boolVal", ttypes.TBoolColumn, False),
    "tinyint": ("byteVal", ttypes.TByteColumn, 0),
    "smallint": ("i16Val", ttypes.TI16Column, 0),
    "int": ("i32Val", ttypes.TI32Column, 0),
    "bigint": ("i64Val", ttypes.TI64Column, 0),
    "float": ("doubleVal", ttypes.TDoubleColumn, 0.0),
    "double": ("doubleVal", ttypes.TDoubleColumn, 0.0),
}


def _description(name: str, kind: str) -> ttypes.TColumnDesc:
    size = None
    if _simple(kind) == "decimal":
        digits = zip(("precision", "scale"), re.findall(r"\d+", kind), strict=True)
        size = ttypes.TTypeQualifiers(
            {part: ttypes.TTypeQualifierValue(int(count)) for part, count in digits}
        )
    # These messages are older than some types.
    older = {"variant": "STRING", "timestamp_ntz": "TIMESTAMP"}
    known = older.get(kind, _simple(kind).upper())
    type_id = ttypes.TTypeId._NAMES_TO_VALUES[f"{known}_TYPE"]
    entry = ttypes.TTypeEntry(ttypes.TPrimitiveTypeEntry(type_id, size))
    return ttypes.TColumnDesc(name, ttypes.TTypeDesc([entry]))


def _values(kind: str, values: list) -> ttypes.TColumn:
    where, column, nothing = NUMBERS.get(
        _simple(kind), ("stringVal", ttypes.TStringColumn, "")
    )
    nulls = sum(1 << at for at, value in enumerate(values) if value is None)
    held = [nothing if value is None else value for value in values]
    if where == "stringVal":
        held = [_text(value) for value in held]
    known = column(held, nulls.to_bytes(len(values) // 8 + 1, "little"))
    return ttypes.TColumn(**{where: known})


def _text(value: Any) -> str:
    """The day and the hour of the session, and a JSON for what has fields."""
    if isinstance(value, datetime):
        return str(value.replace(tzinfo=None))
    return json.dumps(value) if isinstance(value, dict | list) else str(value)


def _token_for(request: urllib.request.Request) -> io.BytesIO:
    """A service principal gives its secret, and gets a token for an hour.

    https://docs.databricks.com/aws/en/dev-tools/auth/oauth-m2m
    """
    assert request.full_url == f"https://{HOST}/oidc/v1/token"
    if request.data is None:
        raise _refusal(request, 405, "Method Not Allowed")
    assert request.data == b"grant_type=client_credentials&scope=sql"
    pair = base64.b64encode(f"{CLIENT_ID}:{CLIENT_SECRET}".encode()).decode()
    if request.get_header("Authorization") != f"Basic {pair}":
        raise _refusal(request, 401, "Client authentication failed")
    answer = {"access_token": TOKEN, "token_type": "Bearer", "expires_in": 3600}
    return io.BytesIO(json.dumps(answer).encode())


def _refusal(request: urllib.request.Request, code: int, why: str) -> HTTPError:
    body = io.BytesIO(json.dumps({"error_description": why}).encode())
    return HTTPError(request.full_url, code, why, Message(), body)


class _Session:
    """What a connection of the driver asks, on its own place and in its time zone."""

    def __init__(
        self, db: duckdb.DuckDBPyConnection, timezone: str, catalog: str, schema: str
    ) -> None:
        self._db = db
        self._db.execute(f"SET TimeZone = '{timezone}'")
        self._db.execute(MACROS)
        try:
            self._db.execute(f'USE "{catalog}"."{schema}"')
        except duckdb.Error as missing:
            name = f"`{catalog}`.`{schema}`"
            raise Refused(f"[SCHEMA_NOT_FOUND] {name} not found") from missing

    def run(self, operation: str, asked: list) -> tuple[list[tuple], list[tuple]]:
        """The names and the types of the columns, and the rows."""
        # ":p0" has a name, "?" only has a place.
        named = {one.name: _given(one) for one in asked if one.name}
        parameters = named or [_given(one) for one in asked]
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
                return [(name, "string") for name in names], rows
        if "information_schema" in operation.lower():
            self._list_columns()
        found = self._db.execute(translated(operation), parameters)
        described = [(name, _type(kind)) for name, kind, *_ in found.description]
        return described, found.fetchall()

    def _list_columns(self) -> None:
        self._db.execute(COLUMNS)
        rows = self._db.execute(
            "SELECT database_name, schema_name, table_name, column_name, column_index, "
            "data_type FROM duckdb_columns() WHERE NOT internal"
        ).fetchall()
        for *where, kind in rows:
            # As the API of Unity Catalog names the types.
            simple = _simple(_type(kind)).upper().replace("BIGINT", "LONG")
            self._db.execute(
                "INSERT INTO described_columns VALUES (?, ?, ?, ?, ?, ?, ?)",
                [*where, simple, _type(kind)],
            )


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
        case exp.Anonymous(name=name) if f"MACRO {name}(" not in MACROS:
            raise Refused(f"[UNRESOLVED_ROUTINE] Cannot resolve routine `{name}`")
        case exp.Cast(to=exp.DataType(this=exp.DataType.Type.TEXT)):
            # A VARIANT gives the text of what it holds, unless that has names inside.
            # https://docs.databricks.com/aws/en/sql/language-manual/functions/cast
            attempt = "try_" if isinstance(node, exp.TryCast) else ""
            return exp.func(f"{attempt}text_of", node.this.transform(_in_duckdb))
        case exp.Div():
            # https://docs.databricks.com/aws/en/sql/language-manual/functions/slashsign
            sides = (node.this, node.expression)
            return exp.func("divided", *(side.transform(_in_duckdb) for side in sides))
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
    # DuckDB adds integers in 128 bits, and Databricks in 64.
    name = name.replace("int128", "bigint").replace("json", "variant")
    return name.replace(": ", ":").replace(", ", ",")


def _simple(kind: str) -> str:
    return re.split(r"[<(]", kind)[0]

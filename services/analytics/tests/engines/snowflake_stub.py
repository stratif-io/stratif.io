"""An imitation of a Snowflake account, for its real driver.

fakesnow answers the queries on DuckDB, through the same HTTP requests as Snowflake.
What it does not do is here, from the reference of Snowflake: who can sign in, what a
session starts with, and the queries that are refused there and accepted by DuckDB. It
shows that stratif.io, the driver and our SQL hold together, and not that Snowflake
takes this SQL.
"""

import contextlib
import gzip
import json
import threading
import time
from collections.abc import Generator, Iterator
from functools import cache
from typing import Any

import fakesnow.arrow
import fakesnow.server
import jwt
import pyarrow
import pytest
import sqlglot
import uvicorn
from cryptography.hazmat.primitives.asymmetric import rsa
from fakesnow.cursor import FakeSnowflakeCursor
from fakesnow.instance import FakeSnow
from fakesnow.variables import Variables
from snowflake.connector.errors import ProgrammingError
from sqlglot import exp
from starlette.datastructures import QueryParams
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

PASSWORD = "a password"
TOKEN = "a programmatic access token"

# What the administrator chose for every session that does not ask for something else:
# a day that starts far from Greenwich, and a week that starts on a Sunday.
# https://docs.snowflake.com/en/sql-reference/parameters
SETTINGS = {"TIMEZONE": "America/Los_Angeles", "WEEK_START": 7}


class Account:
    """The server. Its user has a password, an access token and a key."""

    def __init__(self) -> None:
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.credentials = {
            "account": "myorg-imitation",
            "user": "somebody",
            "password": PASSWORD,
            "warehouse": "WH",
            "database": "DB",
            "schema": "PUBLIC",
        }

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        request = Request(scope, receive)
        answer: ASGIApp = fakesnow.server.app
        if scope["path"] == "/session/v1/login-request":
            answer = await self._login(request)
        elif scope["path"] == "/queries/v1/query-request":
            answer = await _query(request)
        await answer(scope, receive, send)

    async def _login(self, request: Request) -> JSONResponse:
        said = json.loads(gzip.decompress(await request.body()))["data"]
        settings = said["SESSION_PARAMETERS"]
        if refusal := self._stranger(said):
            return _refusal(*refusal)
        checked = settings.get("CLIENT_VALIDATE_DEFAULT_PARAMETERS")
        if checked and (missing := self._missing(request.query_params)):
            why = f"The requested {missing} does not exist or not authorized."
            return _refusal("390201", why)
        answer = await fakesnow.server.login_request(request)
        token = json.loads(bytes(answer.body))["data"]["token"]
        session: Any = fakesnow.server.sessions[token]
        session.settings = SETTINGS | settings
        _run(session._duck_conn, f"SET TimeZone = '{session.settings['TIMEZONE']}'")
        return answer

    def _stranger(self, said: dict) -> tuple[str, str] | None:
        """https://docs.snowflake.com/en/user-guide/key-pair-auth"""
        if said.get("AUTHENTICATOR") == "SNOWFLAKE_JWT":
            try:
                jwt.decode(said["TOKEN"], self.key.public_key(), algorithms=["RS256"])
            except jwt.InvalidTokenError:
                return "394300", "JWT token is invalid."
        elif said.get("PASSWORD") not in (PASSWORD, TOKEN):
            return "390100", "Incorrect username or password was specified."
        return None

    def _missing(self, place: QueryParams) -> str | None:
        """Without this check a session starts, and its first query fails.

        https://docs.snowflake.com/en/developer-guide/python-connector/python-connector-api
        """
        everything = "SELECT catalog_name, schema_name FROM information_schema.schemata"
        rows = _run(fakesnow.server.shared_fs.duck_conn.cursor(), everything)
        database = place["databaseName"].upper()
        there = {
            "warehouse": {self.credentials["warehouse"]},
            "database": {catalog.upper() for catalog, _ in rows},
            "schema": {s.upper() for catalog, s in rows if catalog.upper() == database},
        }
        asked = {what: place.get(what, place.get(f"{what}Name", "")) for what in there}
        return next((w for w in there if asked[w].upper() not in there[w]), None)


async def _query(request: Request) -> JSONResponse:
    """What fakesnow does not know is refused: the driver would ask again for minutes."""
    try:
        answer = await fakesnow.server.query_request(request)
    except Exception as error:
        return _refusal("261000", f"fakesnow: {error!r}")
    answer.status_code = 200 if answer.status_code == 500 else answer.status_code
    return answer


def _refusal(code: str, message: str) -> JSONResponse:
    said = {"success": False, "code": code, "message": message, "data": {}}
    return JSONResponse(said)


def _run(conn, sql: str) -> list[tuple]:
    return conn.execute(sql).fetchall()


@contextlib.contextmanager
def account() -> Generator[Account]:
    """The account, for the time of the block."""
    imitation = Account()
    config = uvicorn.Config(imitation, port=0, lifespan="off", log_config=None)
    server = uvicorn.Server(config)
    with pytest.MonkeyPatch.context() as patched:
        # Snowflake does not create the schema that somebody asks for.
        shared = FakeSnow(create_schema_on_connect=False)
        shared.connect("DB").cursor().execute("CREATE SCHEMA PUBLIC")
        patched.setattr(fakesnow.server, "shared_fs", shared)
        _encode_every_time_zone(patched)
        _refuse_as_snowflake(patched)
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        while not server.started:
            time.sleep(0.01)
        host, port = server.servers[0].sockets[0].getsockname()
        imitation.credentials |= {"host": host, "port": port, "protocol": "http"}
        yield imitation
        server.should_exit = True
        thread.join()


def _encode_every_time_zone(patched: pytest.MonkeyPatch) -> None:
    """fakesnow only sends the dates of a session in UTC."""
    encode = fakesnow.arrow.timestamp_to_sf_struct

    def encoded(times: pyarrow.ChunkedArray) -> pyarrow.Array:
        in_utc = pyarrow.timestamp("us", "UTC") if times.type.tz else times.type
        return encode(times.cast(in_utc))

    patched.setattr(fakesnow.arrow, "timestamp_to_sf_struct", encoded)


# ── What Snowflake refuses ───────────────────────────────────────────────────


def _refuse_as_snowflake(patched: pytest.MonkeyPatch) -> None:
    run = FakeSnowflakeCursor.execute

    def execute(self, command, params=None, **kwargs):
        if not hasattr(self._conn, "settings"):  # Nobody signed in to the account.
            return run(self, command, params, **kwargs)
        refusals = refused(command)
        if paths := paths_in_columns(command):
            texts = _run(self._duck_conn, TEXTS)
            refusals = [*refusals, *_paths_in_texts(paths, texts)]
        if names := names_read(command):
            known = {name for row in _run(self._duck_conn, NAMES) for name in row}
            refusals = [
                *refusals,
                *(f"invalid identifier '{n}'" for n in names - known),
            ]
        if refusals:
            message = f"SQL compilation error: {refusals[0]}"
            raise ProgrammingError(message, errno=1003, sqlstate="42000")
        if self._conn.settings["WEEK_START"] == 7 and "'week'" in command.lower():
            command = weeks_from_sunday(command)
        if " / " in command:
            command = divisions_checked(command)
        return run(self, command, params, **kwargs)

    patched.setattr(FakeSnowflakeCursor, "execute", execute)
    # The other way round, fakesnow takes the "$browser" of a quoted name for a variable.
    # https://docs.snowflake.com/en/sql-reference/identifiers-syntax
    patched.setattr(Variables, "inline_variables", lambda _, sql: sql)


@cache
def parsed(sql: str) -> list[exp.Expr]:
    return [step for step in sqlglot.parse(sql, read="snowflake") if step]


@cache
def refused(sql: str) -> list[str]:
    return [
        refusal
        for statement in parsed(sql)
        for rule in (
            _steps_that_read_themselves,
            _intervals_alone,
            _subqueries_out_of_place,
        )
        for refusal in rule(statement)
    ]


def _steps_that_read_themselves(statement: exp.Expr) -> Iterator[str]:
    """« CTEs can be recursive whether or not RECURSIVE was specified »: the name of a
    step hides the table that has the same one.

    https://docs.snowflake.com/en/sql-reference/constructs/with
    """
    for step in statement.find_all(exp.CTE):
        name = step.alias.upper()
        inside = {other.alias.upper() for other in step.this.find_all(exp.CTE)}
        if name not in inside and any(
            table.name.upper() == name and not table.db
            for table in step.this.find_all(exp.Table)
        ):
            yield f"'{name}' is an invalid Recursive CTE"


def _intervals_alone(statement: exp.Expr) -> Iterator[str]:
    """An interval is only a constant to add to a date or to take from it.

    https://docs.snowflake.com/en/sql-reference/data-types-datetime#interval-constants
    """
    for interval in statement.find_all(exp.Interval):
        if not isinstance(interval.parent, exp.Add | exp.Sub):
            yield f"unexpected {interval.sql('snowflake')}"


def _subqueries_out_of_place(statement: exp.Expr) -> Iterator[str]:
    """« EXISTS, ANY / ALL, and IN subqueries in WHERE clauses », and nowhere else.

    https://docs.snowflake.com/en/user-guide/querying-subqueries
    """
    for test in statement.find_all(exp.In, exp.Exists):
        reads = isinstance(test, exp.Exists) or test.args.get("query")
        clause = test.find_ancestor(exp.Where, exp.Select)
        if reads and not isinstance(clause, exp.Where):
            yield "Unsupported subquery type cannot be evaluated"


@cache
def weeks_from_sunday(sql: str) -> str:
    """https://docs.snowflake.com/en/sql-reference/functions-date-time#calendar-weeks-and-weekdays"""

    def shifted(node: exp.Expr) -> exp.Expr:
        if isinstance(node, exp.TimestampTrunc) and node.text("unit") == "WEEK":
            monday = (
                f"DATE_TRUNC('week', DATEADD('day', 1, {node.this.sql('snowflake')}))"
            )
            return exp.maybe_parse(f"DATEADD('day', -1, {monday})", dialect="snowflake")
        return node

    return ";".join(s.transform(shifted).sql("snowflake") for s in parsed(sql))


@cache
def divisions_checked(sql: str) -> str:
    """https://docs.snowflake.com/en/sql-reference/functions/div0"""

    def checked(node: exp.Expr) -> exp.Expr:
        if isinstance(node, exp.Div):
            error = exp.func("ERROR", exp.Literal.string("Division by zero"))
            return exp.case().when(node.expression.eq(0), error).else_(node.copy())
        return node

    return ";".join(s.transform(checked).sql("snowflake") for s in parsed(sql))


TEXTS = """
    SELECT table_name, column_name FROM duckdb_columns()
    WHERE data_type = 'VARCHAR' AND schema_name = current_schema()
"""


@cache
def paths_in_columns(sql: str) -> set[tuple[str, str]]:
    """The columns that are read as a JSON, in each table: ``"PROPS":"plan"``."""
    return {
        (table.name.upper(), path.this.name)
        for statement in parsed(sql)
        for path in statement.find_all(exp.JSONExtract)
        if isinstance(path.this, exp.Column)
        for table in statement.find_all(exp.Table)
    }


NAMES = """
    SELECT database_name, schema_name, table_name, column_name FROM duckdb_columns()
"""


@cache
def names_read(sql: str) -> set[str]:
    """What a query reads, and does not name itself: DuckDB does not mind capitals.

    Without quotes a name becomes capitals. Between them it is exact.
    https://docs.snowflake.com/en/sql-reference/identifiers-syntax
    """
    names: dict[bool, set[str]] = {True: set(), False: set()}
    for query in parsed(sql):
        for name in query.find_all(exp.Identifier) if _is_ours(query) else ():
            is_given = name.arg_key == "alias" or isinstance(
                name.parent, exp.TableAlias
            )
            names[is_given].add(name.name if name.quoted else name.name.upper())
    return names[False] - names[True]


def _is_ours(statement: exp.Expr) -> bool:
    """A query, and not on the lists that Snowflake keeps."""
    schemas = {table.db.upper() for table in statement.find_all(exp.Table)}
    return isinstance(statement, exp.Query) and "INFORMATION_SCHEMA" not in schemas


def _paths_in_texts(
    paths: set[tuple[str, str]], texts: list[tuple[str, str]]
) -> Iterator[str]:
    """A path reads a VARIANT, an OBJECT or an ARRAY, and not a text.

    https://docs.snowflake.com/en/sql-reference/functions/get_path
    """
    for _, column in paths.intersection(texts):
        yield f"Invalid argument types for function 'GET': (VARCHAR) in {column}"

"""What the driver leaves to us: a session that is always the same, and shared."""

from __future__ import annotations

import contextlib
from dataclasses import dataclass
from threading import Lock
from typing import Any

from pymysql.connections import Connection
from pymysql.constants import FIELD_TYPE
from pymysql.converters import conversions
from pymysql.err import InterfaceError, MySQLError

# The same whatever the settings of the server. Left alone, 2 / 3 is 0.6667. Its memory
# is not ours to give: a shop can be on the same machine.
SESSION = "time_zone = '+00:00', div_precision_increment = 12"
SQL_MODE = "STRICT_TRANS_TABLES,NO_UNSIGNED_SUBTRACTION"


@dataclass
class Product:
    # "Signup" and "signup" are two names, here as on the other engines.
    exact: str
    sql_mode: str
    limit: str


PRODUCTS = {
    "mysql": Product(
        exact="utf8mb4_0900_bin",
        sql_mode=f"ONLY_FULL_GROUP_BY,{SQL_MODE}",
        limit="max_execution_time = {seconds}000",
    ),
    "mariadb": Product(
        exact="utf8mb4_nopad_bin",
        # Its own ONLY_FULL_GROUP_BY refuses queries that are right.
        sql_mode=SQL_MODE,
        limit="max_statement_time = {seconds}",
    ),
}
# The number of the character set of what is not a text.
BYTES = 63
TEXTS = {
    FIELD_TYPE.STRING,
    FIELD_TYPE.VAR_STRING,
    FIELD_TYPE.VARCHAR,
    FIELD_TYPE.TINY_BLOB,
    FIELD_TYPE.BLOB,
    FIELD_TYPE.MEDIUM_BLOB,
    FIELD_TYPE.LONG_BLOB,
    FIELD_TYPE.GEOMETRY,
}


def text_of(value: str | bytes) -> str:
    """An identifier is often kept as bytes: shown as ``HEX()`` writes it."""
    if isinstance(value, str):
        return value
    try:
        return value.decode()
    except UnicodeDecodeError:
        return value.hex().upper()


READ_AS = {
    **conversions,
    **dict.fromkeys(TEXTS, text_of),
    FIELD_TYPE.BIT: int.from_bytes,
    FIELD_TYPE.TIME: str,
}


class SharedConnection(Connection):
    """Several threads can ask it: each one waits for its turn.

    An error says what the server said. A lost connection is an ``InterfaceError``.
    """

    def __init__(self, *, connect_timeout: int, password: str, **options: Any):
        self.turn = Lock()
        try:
            super().__init__(
                # A text would lose what Latin-1 does not have.
                password=password.encode(),
                connect_timeout=connect_timeout,
                read_timeout=connect_timeout,
                autocommit=True,
                conv=READ_AS,
                **options,
            )
        except MySQLError as error:
            raise InterfaceError(_said_by(error)) from error

    def prepare(self, *, read_only: bool, query_seconds: int, grace: int) -> None:
        product = PRODUCTS["mariadb" if "MariaDB" in self.server_version else "mysql"]
        try:
            self.set_character_set("utf8mb4", product.exact)
        except MySQLError as error:
            raise InterfaceError(
                "stratif.io needs MySQL 8.0.17 or MariaDB 10.2, or a later version. "
                f"This server is {self.server_version}"
            ) from error
        self.ask(f"SET SESSION {SESSION}, sql_mode = '{product.sql_mode}'")
        if read_only:
            self.ask(f"SET SESSION {product.limit.format(seconds=query_seconds)}")
            self.ask("SET SESSION TRANSACTION READ ONLY")
        # It can take its time now, but not longer than the server gives it.
        self._read_timeout = query_seconds + grace

    def ask(
        self, query: str, params: list | None = None
    ) -> tuple[list[str], list[tuple]]:
        """The names of the columns, and the rows."""
        with self._asked(query, params) as cursor:
            names = [column[0] for column in cursor.description or []]
            return names, list(cursor.fetchall())

    def kinds(self, query: str) -> dict[str, str]:
        """What each column holds: a text, bytes, bits, JSON, or nothing special."""
        with self._asked(query) as cursor:
            return {field.name: _kind(field) for field in cursor._result.fields}

    @contextlib.contextmanager
    def _asked(self, query: str, params: list | None = None):
        with self.turn:
            try:
                with self.cursor() as cursor:
                    cursor.execute(query, params)
                    yield cursor
            except MySQLError as error:
                kind = type(error) if self.open else InterfaceError
                raise kind(_said_by(error)) from error

    def close(self) -> None:
        # In the middle of the answer to another thread, that one closes it: the driver
        # does so when nobody has the connection any more.
        if self.turn.acquire(blocking=False):
            try:
                super().close()
            finally:
                self.turn.release()


def _said_by(error: Exception) -> str:
    """The driver gives a number and a text. People read the text."""
    match error.args:
        case (0, _):
            return "The connection was closed"
        case (number, text):
            return f"{text} (error {number})"
    return str(error)


def _kind(field: Any) -> str:
    if field.type_code == FIELD_TYPE.BIT:
        return "bits"
    if field.type_code == FIELD_TYPE.JSON:
        return "json"
    if field.type_code in TEXTS:
        return "bytes" if field.charsetnr == BYTES else "text"
    return ""

"""Databricks database backend."""

from __future__ import annotations

import base64
import contextlib
import itertools
import json
import re
import urllib.request
from collections.abc import Iterable, Iterator, Sequence
from http.client import HTTPException
from typing import Any
from urllib.error import HTTPError

from pydantic import BaseModel

from services.analytics.backends._utils import (
    _to_named_params,
    finite,
    infer_type,
    json_properties,
    pick_events_table,
    quoted,
    suggest_fields,
    tables_of,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.databricks.credentials import DatabricksCredentials

# Its driver sends one request at a time on a connection, and a page asks about ten.
CONNECTIONS = 4


def _parse_struct_fields(sql_type: str, path: str) -> list[dict]:
    """The fields of ``struct<device:string,page:struct<url:string>>``, as properties."""
    if not sql_type.lower().startswith("struct<"):
        return []
    fields, depth = [""], 0
    for sign in sql_type[len("struct<") : -1]:
        depth += (sign in "<(") - (sign in ">)")
        if sign == "," and depth == 0:
            fields.append("")
        else:
            fields[-1] += sign
    found = []
    for field in fields:
        name, _, kind = field.strip().partition(":")
        where = f"{path}.{name.strip('`')}"
        found += _parse_struct_fields(kind.strip(), where) or [
            {"name": where.partition(".")[2], "path": where, "type": infer_type(kind)}
        ]
    return found


def _token_for(creds: DatabricksCredentials) -> str:
    """What a service principal gets for its secret. It lives longer than a connection.

    https://docs.databricks.com/aws/en/dev-tools/auth/oauth-m2m
    """
    from databricks.sql.exc import OperationalError

    pair = base64.b64encode(f"{creds.client_id}:{creds.client_secret}".encode())
    try:
        answer = _ask(
            creds.host,
            data=b"grant_type=client_credentials&scope=sql",
            headers={"Authorization": f"Basic {pair.decode()}"},
        )
        return json.loads(answer)["access_token"]
    except HTTPError as refusal:
        why = refusal.read(300).decode(errors="replace")
    except (ValueError, KeyError) as error:
        why = str(error)
    raise OperationalError(f"Databricks gave no token to this client ID: {why}")


def _find(host: str) -> None:
    """The driver would look for a wrong host for 15 minutes, before it says so."""
    # A refusal is an answer: the driver says the rest.
    with contextlib.suppress(HTTPError):
        _ask(host)


def _ask(host: str, **asked: Any) -> bytes:
    """What the page of a workspace that gives the tokens says."""
    from databricks.sql.exc import OperationalError

    try:
        request = urllib.request.Request(f"https://{host}/oidc/v1/token", **asked)
        with urllib.request.urlopen(request, timeout=10) as answer:
            return answer.read()
    except HTTPError:
        raise
    except (OSError, HTTPException, ValueError) as error:
        raise OperationalError(f"No answer from {host}: {error}") from error


class DatabricksBackend:
    def __init__(self) -> None:
        self._turn = itertools.cycle(range(CONNECTIONS))

    @property
    def dialect_name(self) -> str:
        return "databricks"

    @property
    def identifier_quote_char(self) -> str:
        return "`"

    @property
    def use_pool(self) -> bool:
        return True

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> DatabricksCredentials:
        return DatabricksCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = DatabricksCredentials.model_validate(credentials.model_dump())
        return f"databricks://token:****@{creds.host}?http_path={creds.http_path}"

    def open(self, credentials: BaseModel, read_only: bool = True) -> Any:
        from databricks import sql as dbsql

        creds = DatabricksCredentials.model_validate(credentials.model_dump())
        if creds.token:
            _find(creds.host)
        return dbsql.connect(
            server_hostname=creds.host,
            http_path=creds.http_path,
            access_token=creds.token or _token_for(creds),
            catalog=creds.catalog or None,
            schema=creds.schema_name or None,
            # A workspace can have another one, and the days would start elsewhere.
            session_configuration={"TIMEZONE": "UTC"},
        )

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "databricks", next(self._turn))

    def is_connection_error(self, exc: Exception) -> bool:
        from databricks.sql.exc import Error, ServerOperationError

        # That one is what the warehouse says of a query.
        return isinstance(exc, Error) and not isinstance(exc, ServerOperationError)

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        return frozenset(self.get_column_types(conn, table_expr).keys())

    def get_column_types(self, conn: Any, table_expr: str) -> dict[str, str]:
        """Return {col_name: sql_type_string} from cursor.description."""
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT * FROM {table_expr} LIMIT 0")
                return {
                    d[0]: (d[1] if isinstance(d[1], str) else str(d[1]))
                    for d in (cursor.description or [])
                }
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return {}

    def resolve_prop_expr(self, path: str, col_types: dict[str, str]) -> str:
        """A field of a STRUCT or a key of a MAP, or a key of the JSON in a column."""
        name, _, key = path.partition(".")
        kind = col_types.get(name)
        if key and kind not in ("struct", "map"):
            return self.json_extract_string(f"`{name}`", key)
        value = quoted(path, "`")
        # A VARIANT, that the driver calls a string, can be neither grouped nor compared.
        return f"TRY_CAST({value} AS STRING)" if not key and kind == "string" else value

    def table_exists(self, conn: Any, table_name: str) -> bool:
        try:
            query = f"SELECT 1 FROM {self.table_expr(table_name)} LIMIT 1"
            self.execute(conn, query, None)
            return True
        except Exception:
            return False

    def get_tables(self, conn: Any) -> list[str]:
        query = "SELECT current_catalog(), current_database()"
        [(catalog, schema)] = self.execute(conn, query, None)
        return self._tables_and_views(conn, catalog, schema)

    def _tables_and_views(self, conn: Any, catalog: str, schema: str) -> list[str]:
        query = (
            f"SELECT table_name FROM `{catalog}`.information_schema.tables "
            "WHERE table_catalog = ? AND table_schema = ? ORDER BY table_name"
        )
        # ``hive_metastore``, older than Unity Catalog, has no such list.
        with contextlib.suppress(Exception):
            if listed := self.execute(conn, query, [catalog, schema]):
                return [name for (name,) in listed]
        query = f"SHOW TABLES IN `{catalog}`.`{schema}`"
        return [name for *_, name, _ in self.execute(conn, query, None)]

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        try:
            cursor = conn.cursor()
            try:
                cursor.execute(f"SELECT * FROM {self.table_expr(table)} LIMIT 0")
                return [d[0] for d in cursor.description or []]
            finally:
                with contextlib.suppress(Exception):
                    cursor.close()
        except Exception:
            return []

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        cursor = conn.cursor()
        try:
            if catalog is None:
                cursor.execute("SHOW CATALOGS")
                rows = cursor.fetchall()
                return [
                    {"name": r[0], "full_name": r[0], "kind": "catalog"} for r in rows
                ]
            if schema is None:
                cursor.execute(f"SHOW SCHEMAS IN `{catalog}`")
                rows = cursor.fetchall()
                return [
                    {"name": r[0], "full_name": f"{catalog}.{r[0]}", "kind": "schema"}
                    for r in rows
                    if r[0] != "information_schema"
                ]
            return [
                {
                    "name": name,
                    "full_name": f"{catalog}.{schema}.{name}",
                    "kind": "table",
                }
                for name in self._tables_and_views(conn, catalog, schema)
            ]
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def read_tables(self, conn: Any) -> list[TableInfo]:
        here = self.execute(conn, "SELECT current_database()", None)[0][0]
        columns: Iterable[Sequence] = []
        links: list[tuple] = []
        # ``hive_metastore`` has no such lists.
        with contextlib.suppress(Exception):
            columns = self.execute(
                conn,
                # "bigint", when data_type says LONG.
                "SELECT table_schema, table_name, column_name, full_data_type "
                "FROM information_schema.columns "
                "WHERE table_schema <> 'information_schema' "
                "ORDER BY table_schema, table_name, ordinal_position",
                None,
            )
            links = self._declared_links(conn)
        return tables_of(columns or self._described(conn, here), links, here)

    def _declared_links(self, conn: Any) -> list[tuple]:
        """The foreign keys of one column."""
        of_the_key = ", ".join(
            f"MAX({side}.table_schema), MAX({side}.table_name), MAX({side}.column_name)"
            for side in ("child", "parent")
        )
        return self.execute(
            conn,
            f"""
            SELECT {of_the_key}
            FROM information_schema.referential_constraints AS link
            JOIN information_schema.key_column_usage AS child
                ON child.constraint_schema = link.constraint_schema
                AND child.constraint_name = link.constraint_name
            JOIN information_schema.key_column_usage AS parent
                ON parent.constraint_catalog = link.unique_constraint_catalog
                AND parent.constraint_schema = link.unique_constraint_schema
                AND parent.constraint_name = link.unique_constraint_name
                AND parent.ordinal_position = child.position_in_unique_constraint
            GROUP BY link.constraint_schema, link.constraint_name
            HAVING COUNT(*) = 1
            """,
            None,
        )

    def _described(self, conn: Any, schema: str) -> Iterator[Sequence]:
        """The columns of a schema, one table at a time."""
        for *_, table, is_temporary in self.execute(
            conn, f"SHOW TABLES IN `{schema}`", None
        ):
            if not is_temporary:
                for column in self._columns(conn, f"{schema}.{table}"):
                    yield schema, table, column.name, column.type

    def _columns(self, conn: Any, table: str) -> list[ColumnInfo]:
        """The columns of a table, with their whole type: ``struct<device:string>``."""
        rows = self.execute(conn, f"DESCRIBE TABLE {self.table_expr(table)}", None)
        # The partitions come next, after a "#", and are columns already said.
        named = itertools.takewhile(lambda row: row[0] and row[0][0] != "#", rows)
        return [ColumnInfo(name, kind) for name, kind, *_ in named]

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        if events_table_hint and "." in events_table_hint:
            tables = [events_table_hint]
            events_table = events_table_hint
        else:
            [here] = self.execute(
                conn, "SELECT current_catalog(), current_database()", None
            )
            tables = self.get_tables(conn)
            chosen = pick_events_table(tables, events_table_hint)
            events_table = ".".join([*here, chosen]) if chosen else ""
        columns = self._columns(conn, events_table) if events_table else []
        suggestions = suggest_fields(columns)
        others = [c for c in columns if c.name not in suggestions.values()]
        said = self._first_values(conn, events_table, others)
        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=[
                prop
                for column in others
                for prop in _parse_struct_fields(column.type, column.name)
                or json_properties(column.name, said.get(column.name, ()))
                or [
                    {
                        "name": column.name,
                        "path": column.name,
                        "type": infer_type(column.type),
                    }
                ]
            ],
        )

    def _first_values(
        self, conn: Any, table: str, columns: list[ColumnInfo]
    ) -> dict[str, tuple]:
        """What the columns that can hold a JSON say in the first rows."""
        texts = {
            column.name: f"`{column.name}`"
            if column.type == "string"
            else f"to_json(`{column.name}`)"
            for column in columns
            if column.type.partition("<")[0] in ("string", "variant", "map")
        }
        if not texts:
            return {}
        names = ", ".join(texts.values())
        query = f"SELECT {names} FROM {self.table_expr(table)} LIMIT 500"
        rows = self.execute(conn, query, None)
        return dict(zip(texts, zip(*rows, strict=True), strict=False))

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        named_query, named_params = _to_named_params(query, params or [])
        cursor = conn.cursor()
        try:
            cursor.execute(named_query, named_params or None)
            return cursor.fetchall()
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        named_query, named_params = _to_named_params(query, params or [])
        cursor = conn.cursor()
        try:
            cursor.execute(named_query, named_params or None)
            columns = (
                [desc[0] for desc in cursor.description] if cursor.description else []
            )
            rows = cursor.fetchall()
            return columns, rows
        finally:
            with contextlib.suppress(Exception):
                cursor.close()

    def table_expr(self, name: str) -> str:
        return quoted(name, "`")

    def build_events_cte(
        self,
        source: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        q = "`"
        core = f"{q}{uid_field}{q} AS user_id, {q}{ts_field}{q} AS timestamp, {q}{en_field}{q} AS event_name"
        remapped_src = {uid_field, ts_field, en_field}
        excl = ", ".join(f"{q}{c}{q}" for c in sorted(remapped_src))
        return f"(SELECT {core}, * EXCEPT ({excl}) FROM {source})"

    def prepend_events_cte(self, cte_body: str, query: str) -> str:
        q = query.strip()
        cte_def = f"events AS {cte_body}"
        m = re.match(r"(with\s+)", q, re.IGNORECASE)
        if m:
            return q[: m.end()] + cte_def + ", " + q[m.end() :]
        return f"WITH {cte_def} {q}"

    def step(self, name: str, sql: str) -> str:
        return f"{name} AS ({sql})"

    def date_trunc(self, unit: str, col: str) -> str:
        return f"DATE_TRUNC('{unit}', {col})"

    def add_days(self, day: str, days: str) -> str:
        return f"DATE_ADD({day}, {days})"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        return definition, ""

    def lead(self, column: str, rows: int, window: str) -> str:
        return f"LEAD({column}, {rows}) OVER ({window})"

    def highest_first(self, expr: str) -> str:
        return f"{expr} DESC NULLS LAST"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"DATEDIFF({end}, {start})"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"(unix_timestamp({end}) - unix_timestamp({start}))"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        return f"{later} > {earlier} + INTERVAL '{minutes}' MINUTE"

    def string_concat(self, *parts: str) -> str:
        return " || ".join(parts)

    def text(self, value: str) -> str:
        return text_with_escapes(value)

    def cast_to_text(self, expr: str) -> str:
        return f"CAST({expr} AS STRING)"

    def nested(self, expr: str | None) -> str:
        return f"to_json({expr})" if expr else self.cast_to_text("NULL")

    def as_timestamp(self, expr: str) -> str:
        return f"CAST({expr} AS TIMESTAMP)"

    def from_epoch(self, seconds: str) -> str:
        return f"timestamp_seconds({seconds})"

    def contains(self, expr: str) -> str:
        return f"POSITION(LOWER(?) IN LOWER({self.cast_to_text(expr)})) > 0"

    def to_number(self, expr: str) -> str:
        return finite(f"TRY_CAST({expr} AS DOUBLE)")

    def json_extract_string(self, col: str, key: str) -> str:
        # Between brackets the capitals count. It reads a STRING and a VARIANT.
        steps = "".join(f"[{self.text(step)}]" for step in key.split("."))
        return f"TRY_CAST({col}:{steps} AS STRING)"

    def extract_hour(self, col: str) -> str:
        return f"CAST(EXTRACT(HOUR FROM {col}) AS INTEGER)"

    def extract_day_of_week(self, col: str) -> str:
        # From 1 for Sunday to 7 for Saturday.
        return f"(DAYOFWEEK({col}) - 1)"

    def extract_year(self, col: str) -> str:
        return f"CAST(EXTRACT(YEAR FROM {col}) AS INTEGER)"

    def extract_month(self, col: str) -> str:
        return f"CAST(EXTRACT(MONTH FROM {col}) AS INTEGER)"

    def extract_week(self, col: str) -> str:
        return f"CAST(EXTRACT(WEEK FROM {col}) AS INTEGER)"

    def extract_quarter(self, col: str) -> str:
        return f"CAST(EXTRACT(QUARTER FROM {col}) AS INTEGER)"

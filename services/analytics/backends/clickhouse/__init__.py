"""ClickHouse database backend."""

from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    infer_type,
    percent_params,
    pick_events_table,
    quoted,
    sample_property_types,
    suggest_fields,
    tables_of,
    text_with_escapes,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo, TableInfo
from services.analytics.backends.clickhouse.credentials import ClickHouseCredentials

_DATE_TRUNC_MAP = {
    "hour": "toStartOfHour",
    "day": "toStartOfDay",
    "week": "toStartOfWeek",
    "month": "toStartOfMonth",
    "quarter": "toStartOfQuarter",
    "year": "toStartOfYear",
}

# Events, to learn the names of the properties. ClickHouse gives any of them, not always the
# same ones: with a few, a rare property was found one day and not the next.
READ = 100_000

# The table of the events, at the end of the step that reads it.
_EVENTS_TABLE_RE = re.compile(r"(?<= FROM )(?:`[^`]+`\.?)+(?=\))")


def _rows(result: Any) -> list[tuple]:
    """Rows with NULL where ClickHouse says NaN, such as the average of nothing."""
    return [
        tuple(None if value != value else value for value in row)
        for row in result.result_rows
    ]


class ClickHouseBackend:
    @property
    def dialect_name(self) -> str:
        return "clickhouse"

    @property
    def identifier_quote_char(self) -> str:
        return "`"

    @property
    def use_pool(self) -> bool:
        return False

    @property
    def dates_are_texts(self) -> bool:
        return False

    def parse_credentials(self, raw: dict) -> ClickHouseCredentials:
        return ClickHouseCredentials.model_validate(raw)

    def connection_string(self, credentials: BaseModel) -> str | None:
        creds = ClickHouseCredentials.model_validate(credentials.model_dump())
        scheme = "clickhouses" if creds.secure else "clickhouse"
        return (
            f"{scheme}://{creds.user}:****@{creds.host}:{creds.port}/{creds.database}"
        )

    def open(self, credentials: BaseModel, read_only: bool = True) -> Any:
        import clickhouse_connect
        from clickhouse_connect.driver.exceptions import ProgrammingError

        creds = ClickHouseCredentials.model_validate(credentials.model_dump())
        client = clickhouse_connect.get_client(
            host=creds.host,
            port=creds.port,
            database=creds.database,
            username=creds.user,
            password=creds.password,
            secure=creds.secure,
        )
        if creds.always_final:
            try:
                # Of every table a query reads, in every step.
                client.set_client_setting("final", 1)
            except ProgrammingError:
                # The account cannot change its settings (readonly = 1), or the server
                # is older than this one: the query says it, for the events table only.
                client.final_in_sql = True  # ty: ignore[missing-attribute]
        return client

    def pool_key(self, connection_id: str, credentials: BaseModel) -> tuple:
        return (connection_id, "clickhouse")

    def is_connection_error(self, exc: Exception) -> bool:
        try:
            from clickhouse_connect.driver.exceptions import OperationalError

            return isinstance(exc, OperationalError)
        except ImportError:
            return False

    def get_table_columns(self, conn: Any, table_expr: str) -> frozenset[str]:
        try:
            result = conn.query(f"SELECT * FROM {table_expr} LIMIT 0")
            return (
                frozenset(result.column_names) if result.column_names else frozenset()
            )
        except Exception:
            return frozenset()

    def table_exists(self, conn: Any, table_name: str) -> bool:
        try:
            conn.query(f"SELECT 1 FROM `{table_name}` LIMIT 1")
            return True
        except Exception:
            return False

    def get_tables(self, conn: Any) -> list[str]:
        result = conn.query("SHOW TABLES")
        return [row[0] for row in result.result_rows]

    def _described(self, conn: Any, table: str) -> list[tuple[str, str]]:
        """The columns with their types, computed ones too: ``*`` leaves them out."""
        described = conn.query(f"DESCRIBE TABLE {table}").result_rows
        # An ephemeral one is only there to be written: no query can read it.
        return [(name, typ) for name, typ, kind, *_ in described if kind != "EPHEMERAL"]

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        try:
            return [name for name, _ in self._described(conn, self.table_expr(table))]
        except Exception:
            return []

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        if schema is None:
            result = conn.query("SHOW DATABASES")
            return [
                {"name": r[0], "full_name": r[0], "kind": "schema"}
                for r in result.result_rows
                if r[0].lower() not in ("system", "information_schema")
            ]
        result = conn.query(f"SHOW TABLES FROM `{schema}`")
        return [
            {"name": r[0], "full_name": f"{schema}.{r[0]}", "kind": "table"}
            for r in result.result_rows
        ]

    def read_tables(self, conn: Any) -> list[TableInfo]:
        columns = conn.query(
            "SELECT database, table, name, type FROM system.columns WHERE database "
            "NOT IN ('system', 'INFORMATION_SCHEMA', 'information_schema') "
            "AND NOT startsWith(table, '.inner') AND default_kind <> 'EPHEMERAL' "
            "ORDER BY database, table, position"
        ).result_rows
        here = conn.query("SELECT currentDatabase()").result_rows[0][0]
        return tables_of(columns, [], here)

    def detect_schema(self, conn: Any, events_table_hint: str | None) -> SchemaInfo:
        tables = self.get_tables(conn)
        events_table = pick_events_table(tables, events_table_hint)
        if not events_table:
            return SchemaInfo(
                tables=tables,
                events_table="",
                columns=[],
                suggestions={},
                proposed_custom_properties=[],
            )

        all_rows = self._described(conn, f"`{events_table}`")

        # Only top-level columns (no dots) form the schema columns list.
        top_level = [(name, typ) for name, typ in all_rows if "." not in name]
        columns = [ColumnInfo(name=name, type=typ) for name, typ in top_level]
        suggestions = suggest_fields(columns)
        core_values = set(suggestions.values())

        proposed: list[dict] = []
        json_exploded: set[str] = set()

        def _extract_json_keys(col_name: str) -> list[str]:
            try:
                r = conn.query(
                    f"SELECT DISTINCT arrayJoin(JSONExtractKeys(`{col_name}`)) AS k "
                    f"FROM (SELECT `{col_name}` FROM `{events_table}` "
                    f"WHERE `{col_name}` != '' LIMIT {READ}) "
                    f"LIMIT 500"
                )
                return [row[0] for row in r.result_rows if row[0]]
            except Exception:
                return []

        def _looks_like_json(col_name: str) -> bool:
            """Sample one non-null value and check if it's a JSON object."""
            try:
                r = conn.query(
                    f"SELECT `{col_name}` FROM `{events_table}` "
                    f"WHERE `{col_name}` IS NOT NULL AND `{col_name}` != '' LIMIT 1"
                )
                if not r.result_rows:
                    return False
                val = str(r.result_rows[0][0]).strip()
                return val.startswith("{")
            except Exception:
                return False

        def _ch_execute(sql: str):
            try:
                r = conn.query(sql.replace(f'"{events_table}"', f"`{events_table}`"))
                return [tuple(row) for row in r.result_rows]
            except Exception:
                return None

        for col in columns:
            if col.name in core_values:
                continue
            typ_upper = col.type.upper()
            is_json_type = any(t in typ_upper for t in ("JSON", "OBJECT"))
            is_string_type = "STRING" in typ_upper

            if is_json_type or is_string_type:
                should_explode = is_json_type or _looks_like_json(col.name)
            else:
                should_explode = False

            if should_explode:
                keys = _extract_json_keys(col.name)
                if keys:
                    string_props = []
                    for k in keys:
                        try:
                            r = conn.query(
                                f"SELECT DISTINCT arrayJoin(JSONExtractKeys(`{col.name}`, '{k}')) AS sk "
                                f"FROM (SELECT `{col.name}` FROM `{events_table}` "
                                f"WHERE JSONType(`{col.name}`, '{k}') = 'Object' LIMIT {READ}) "
                                f"LIMIT 500"
                            )
                            sub_keys = [row[0] for row in r.result_rows if row[0]]
                        except Exception:
                            sub_keys = []
                        if sub_keys:
                            for sk in sub_keys:
                                string_props.append(
                                    {
                                        "name": f"{k}.{sk}",
                                        "path": f"{col.name}.{k}.{sk}",
                                        "type": "string",
                                    }
                                )
                        else:
                            string_props.append(
                                {"name": k, "path": f"{col.name}.{k}", "type": "string"}
                            )
                    prop_exprs = {
                        p["name"]: self.json_extract_string(col.name, p["name"])
                        for p in string_props
                    }
                    upgrades = sample_property_types(
                        _ch_execute, events_table, prop_exprs, self.to_number
                    )
                    for p in string_props:
                        if p["name"] in upgrades:
                            p["type"] = upgrades[p["name"]]
                    proposed.extend(string_props)
                    json_exploded.add(col.name)
                    continue

            # Not JSON or no keys found — propose the column directly.
            proposed.append(
                {"name": col.name, "path": col.name, "type": infer_type(typ_upper)}
            )

        return SchemaInfo(
            tables=tables,
            events_table=events_table,
            columns=columns,
            suggestions=suggestions,
            proposed_custom_properties=proposed,
        )

    def execute(self, conn: Any, query: str, params: list | None) -> list[tuple]:
        return self.execute_with_columns(conn, query, params)[1]

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        if getattr(conn, "final_in_sql", False):
            query = _EVENTS_TABLE_RE.sub(r"\g<0> FINAL", query)
        if params:
            query = percent_params(query)
        result = conn.query(query, parameters=params) if params else conn.query(query)
        return list(result.column_names), _rows(result)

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
        extra_cols = sorted(
            {p["path"].split(".")[0] for p in custom_props if "path" in p}
            - remapped_src
        )
        extras = (
            (", " + ", ".join(f"{q}{c}{q}" for c in extra_cols)) if extra_cols else ""
        )
        return f"(SELECT {core}{extras} FROM {source})"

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
        fn = _DATE_TRUNC_MAP.get(unit)
        if fn is None:
            raise ValueError(f"Unsupported date_trunc unit: {unit!r}")
        # toStartOfWeek defaults to Sunday-start; mode=1 forces Monday-start
        # to match ISO week bucketing used by DuckDB/PostgreSQL DATE_TRUNC('week').
        if unit == "week":
            return f"{fn}({col}, 1)"
        return f"{fn}({col})"

    def add_days(self, day: str, days: str) -> str:
        return f"({day} + {days})"

    def window(self, name: str, definition: str) -> tuple[str, str]:
        return definition, ""

    def lead(self, column: str, rows: int, window: str) -> str:
        whole = "ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING"
        return f"leadInFrame({column}, {rows}) OVER ({window} {whole})"

    def highest_first(self, expr: str) -> str:
        return f"{expr} DESC NULLS LAST"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"dateDiff('day', {start}, {end})"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"dateDiff('second', {start}, {end})"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        # In minutes, dateDiff counts those of the clock, and not those that went by.
        return f"dateDiff('second', {earlier}, {later}) > {minutes * 60}"

    def string_concat(self, *parts: str) -> str:
        return f"concat({', '.join(parts)})"

    def text(self, value: str) -> str:
        return text_with_escapes(value)

    def cast_to_text(self, expr: str) -> str:
        return f"toString({expr})"

    def nested(self, expr: str | None) -> str:
        return f"toJSONString({expr})" if expr else "NULL"

    def as_timestamp(self, expr: str) -> str:
        # toDateTime reads neither the T nor the Z that many programs write in a date.
        return f"parseDateTimeBestEffortOrNull({self.cast_to_text(expr)})"

    def from_epoch(self, seconds: str) -> str:
        return f"toDateTime({seconds}, 'UTC')"

    def contains(self, expr: str) -> str:
        return f"POSITION(LOWER(?) IN LOWER({self.cast_to_text(expr)})) > 0"

    def to_number(self, expr: str) -> str:
        return f"ifNotFinite(toFloat64OrNull({self.cast_to_text(expr)}), NULL)"

    def json_extract_string(self, col: str, key: str) -> str:
        # A missing key gives an empty text. The other engines give NULL.
        path = ", ".join(f"'{part}'" for part in key.split("."))
        return f"nullIf(JSONExtractString({col}, {path}), '')"

    def extract_hour(self, col: str) -> str:
        return f"toHour({col})"

    def extract_day_of_week(self, col: str) -> str:
        # From 1 for Monday to 7 for Sunday. The driver would read a "%" as a value.
        return f"MOD(toDayOfWeek({col}), 7)"

    def extract_year(self, col: str) -> str:
        return f"toYear({col})"

    def extract_month(self, col: str) -> str:
        return f"toMonth({col})"

    def extract_week(self, col: str) -> str:
        return f"toWeek({col})"

    def extract_quarter(self, col: str) -> str:
        return f"toQuarter({col})"

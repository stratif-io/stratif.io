"""ClickHouse database backend."""

from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel

from services.analytics.backends._utils import (
    infer_type,
    pick_events_table,
    sample_property_types,
    suggest_fields,
)
from services.analytics.backends.base import ColumnInfo, SchemaInfo
from services.analytics.backends.clickhouse.credentials import ClickHouseCredentials

_DATE_TRUNC_MAP = {
    "hour": "toStartOfHour",
    "day": "toStartOfDay",
    "week": "toStartOfWeek",
    "month": "toStartOfMonth",
    "quarter": "toStartOfQuarter",
    "year": "toStartOfYear",
}

_FROM_TABLE_RE = re.compile(r"\bFROM\s+(`[^`]+`|\S+)", re.IGNORECASE)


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

        creds = ClickHouseCredentials.model_validate(credentials.model_dump())
        client = clickhouse_connect.get_client(
            host=creds.host,
            port=creds.port,
            database=creds.database,
            username=creds.user,
            password=creds.password,
            secure=creds.secure,
        )
        # Carried along so that execute() can read always_final.
        client._creds = creds  # ty: ignore[missing-attribute]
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

    def get_columns_for_browse(self, conn: Any, table: str) -> list[str]:
        try:
            quoted = ".".join(f"`{p}`" for p in table.split("."))
            result = conn.query(f"SELECT * FROM {quoted} LIMIT 0")
            return list(result.column_names) if result.column_names else []
        except Exception:
            return []

    def browse(self, conn: Any, catalog: str | None, schema: str | None) -> list[dict]:
        if schema is None:
            result = conn.query("SHOW DATABASES")
            return [
                {"name": r[0], "full_name": r[0], "kind": "schema"}
                for r in result.result_rows
            ]
        result = conn.query(f"SHOW TABLES FROM `{schema}`")
        return [
            {"name": r[0], "full_name": f"{schema}.{r[0]}", "kind": "table"}
            for r in result.result_rows
        ]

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

        result = conn.query(f"DESCRIBE TABLE `{events_table}`")
        all_rows = [(r[0], r[1]) for r in result.result_rows]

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
                    f"WHERE `{col_name}` != '' LIMIT 1000) "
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
                                f"WHERE JSONType(`{col.name}`, '{k}') = 'Object' LIMIT 1000) "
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
        if params:
            query = query.replace("?", "%s")
        creds = getattr(conn, "_creds", None)
        always_final = getattr(creds, "always_final", False)
        if always_final:
            query = _FROM_TABLE_RE.sub(lambda m: m.group(0) + " FINAL", query, count=1)
        result = conn.query(query, parameters=params) if params else conn.query(query)
        return _rows(result)

    def execute_with_columns(
        self, conn: Any, query: str, params: list | None
    ) -> tuple[list[str], list[tuple]]:
        if params:
            query = query.replace("?", "%s")
        creds = getattr(conn, "_creds", None)
        always_final = getattr(creds, "always_final", False)
        if always_final:
            query = _FROM_TABLE_RE.sub(lambda m: m.group(0) + " FINAL", query, count=1)
        result = conn.query(query, parameters=params) if params else conn.query(query)
        columns = list(result.column_names)
        return columns, _rows(result)

    def build_events_cte(
        self,
        source_table: str,
        uid_field: str,
        ts_field: str,
        en_field: str,
        custom_props: list[dict],
    ) -> str:
        q = "`"
        quoted_table = ".".join(f"{q}{p}{q}" for p in source_table.split("."))
        core = f"{q}{uid_field}{q} AS user_id, {q}{ts_field}{q} AS timestamp, {q}{en_field}{q} AS event_name"
        remapped_src = {uid_field, ts_field, en_field}
        extra_cols = sorted(
            {p["path"].split(".")[0] for p in custom_props if "path" in p}
            - remapped_src
        )
        extras = (
            (", " + ", ".join(f"{q}{c}{q}" for c in extra_cols)) if extra_cols else ""
        )
        return f"(SELECT {core}{extras} FROM {quoted_table})"

    def prepend_events_cte(self, cte_body: str, query: str) -> str:
        q = query.strip()
        cte_def = f"events AS {cte_body}"
        m = re.match(r"(with\s+)", q, re.IGNORECASE)
        if m:
            return q[: m.end()] + cte_def + ", " + q[m.end() :]
        return f"WITH {cte_def} {q}"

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

    def lead(self, column: str, rows: int, window: str) -> str:
        whole = "ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING"
        return f"leadInFrame({column}, {rows}) OVER ({window} {whole})"

    def date_diff_days(self, start: str, end: str) -> str:
        return f"dateDiff('day', {start}, {end})"

    def epoch_diff_seconds(self, start: str, end: str) -> str:
        return f"dateDiff('second', {start}, {end})"

    def interval_minutes_exceeded(self, earlier: str, later: str, minutes: int) -> str:
        return f"dateDiff('minute', {earlier}, {later}) > {minutes}"

    def string_concat(self, *parts: str) -> str:
        return f"concat({', '.join(parts)})"

    def cast_to_text(self, expr: str) -> str:
        return f"toString({expr})"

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

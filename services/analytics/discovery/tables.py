"""The tables of a database, and what it takes to write a query on them."""

import re
from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass

from services.analytics.backends._utils import infer_type
from services.analytics.backends.base import DatabaseBackend, TableInfo

# Enough rows to know what a column holds, and few enough to read them at once.
FIRST_ROWS = 10_000
# A list as short as the countries is worth a filter. A longer one is a text.
MANY_VALUES = 250


@dataclass(frozen=True)
class Sample:
    """What the first rows say of a column, as texts."""

    filled: int
    values: int
    low: str
    high: str

    @property
    def is_list(self) -> bool:
        return 1 < self.values < min(MANY_VALUES, self.filled)


class Table(Mapping[str, str]):
    """A table in a query: ``str(table)`` goes after FROM, ``table["id"]`` elsewhere.

    Capitals do not matter: Snowflake writes ``WEBSITE_ID`` what PostgreSQL has as
    ``website_id``.
    """

    def __init__(self, info: TableInfo, alias: str, backend: DatabaseBackend):
        self.info = info
        self.alias = alias
        self._backend = backend
        self._columns = {column.name.lower(): column for column in info.columns}

    def __str__(self) -> str:
        return f"{self._backend.table_expr(self.info.name)} AS {self.alias}"

    @property
    def of_period(self) -> str:
        """The same, for a log that nobody changes: ``FROM {table.of_period}``."""
        rows = self.info.of_period
        return f"{rows} AS {self.alias}" if rows else str(self)

    def __iter__(self) -> Iterator[str]:
        return iter(self._columns)

    def __len__(self) -> int:
        return len(self._columns)

    def __getitem__(self, column: str) -> str:
        mark, found = self._backend.identifier_quote_char, self._columns[column]
        name = found.name.replace(mark, mark * 2)
        return found.read_as.format(f"{self.alias}.{mark}{name}{mark}")

    def name_of(self, column: str) -> str:
        """The name with its capitals, that can separate words: ``createdAt``."""
        return self._columns[column].name

    def sql_type_of(self, column: str) -> str:
        """``varchar`` for a ``VARCHAR(20)``, ``date`` for a ``Nullable(Date)``."""
        raw = self._columns[column].type.lower()
        return (
            re.sub(r"nullable\(|lowcardinality\(", "", raw).partition("(")[0].strip(")")
        )

    def type_of(self, column: str) -> str:
        """``string``, ``number``, ``boolean`` or ``timestamp``."""
        return infer_type(self._columns[column].type)


class Tables:
    """The tables of one schema."""

    def __init__(self, backend: DatabaseBackend, conn, infos: Iterable[TableInfo]):
        self.backend = backend
        self.conn = conn
        self._infos = {last_name(info.name): info for info in infos}
        self._samples: dict[str, dict[str, Sample]] = {}
        self._doubles: dict[tuple[str, str], bool] = {}

    def __contains__(self, name: str) -> bool:
        return name in self._infos

    def __iter__(self) -> Iterator[str]:
        return iter(self._infos)

    def __len__(self) -> int:
        return len(self._infos)

    def table(self, name: str, alias: str) -> Table:
        return Table(self._infos[name], alias, self.backend)

    def rows(self, query: str) -> list[tuple]:
        return self.backend.execute(self.conn, query, None)

    def forget_unreadable(self) -> list[str]:
        """Leaves out the tables that give an error: a view on a table that is gone."""
        unreadable = []
        for name in self:
            try:
                self.sample(name)
            except Exception:
                # This gives an error too, when the database is what does not answer.
                self.rows("SELECT 1")
                unreadable.append(name)
                # Without a table to read, the reason is worth more than their names.
                if len(unreadable) == len(self):
                    raise
        return [self._infos.pop(name).name for name in unreadable]

    def sample(self, name: str) -> dict[str, Sample]:
        """What each column of a table holds, read once."""
        if name not in self._samples:
            self._samples[name] = self._for_free(name) or self._sample(name)
        return self._samples[name]

    def _for_free(self, name: str) -> dict[str, Sample] | None:
        """On the engines where a query is paid for, and the first rows are not."""
        read = getattr(self.backend, "first_rows", None)
        rows = read and read(self.conn, self._infos[name].name, FIRST_ROWS)
        return rows and {
            column.lower(): Sample(
                len(texts),
                len(set(texts)),
                min(texts, default=""),
                max(texts, default=""),
            )
            for column, texts in rows.items()
        }

    def _sample(self, name: str) -> dict[str, Sample]:
        table = self.table(name, "t")
        texts, reads = [], []
        for number, value in enumerate(table.values()):
            texts.append(f"{self.backend.cast_to_text(value)} AS c{number}")
            reads += [
                read.format(f"c{number}")
                for read in (
                    "COUNT({})",
                    "COUNT(DISTINCT {})",
                    "MIN({})",
                    "MAX({})",
                )
            ]
        rows = f"SELECT {', '.join(texts)} FROM {table} LIMIT {FIRST_ROWS}"
        found = self.rows(f"SELECT {', '.join(reads)} FROM ({rows}) AS some_rows")[0]
        return {
            column: Sample(*found[4 * number : 4 * number + 4])
            for number, column in enumerate(table)
        }

    def is_unique(self, name: str, column: str) -> bool:
        """Whether no two rows have the same value, in the whole table."""
        sample = self.sample(name)[column]
        if sample.values < sample.filled:
            return False
        if sample.filled < FIRST_ROWS:
            return True
        if (name, column) not in self._doubles:
            table = self.table(name, "t")
            doubles = self.rows(
                f"SELECT {table[column]} FROM {table} WHERE {table[column]} IS NOT NULL "
                "GROUP BY 1 HAVING COUNT(*) > 1 LIMIT 1"
            )
            self._doubles[name, column] = bool(doubles)
        return not self._doubles[name, column]

    def quoted(self, name: str) -> str:
        """A name that we gave, as Snowflake keeps it: without capitals."""
        mark = self.backend.identifier_quote_char
        return f"{mark}{name}{mark}"

    def select(self, columns: dict[str, str], *clauses: str) -> str:
        """A query that people can read and change: one column per line."""
        lines = ",\n".join(
            f"  {value} AS {self.quoted(name)}" for name, value in columns.items()
        )
        return "\n".join([f"SELECT\n{lines}", *filter(None, clauses)])

    def written(self, values: dict[str, str], *clauses: str) -> dict[str, str]:
        """The values that are not always empty, out of the rows of these clauses.

        An empty text says nothing: where there are some, the value becomes NULL.
        """
        if not values:
            return {}
        texts = [
            f"{self.backend.cast_to_text(value)} AS c{number}"
            for number, value in enumerate(values.values())
        ]
        counts = [
            f"SUM(CASE WHEN c{number} {test} THEN 1 ELSE 0 END)"
            for number in range(len(texts))
            for test in ("<> ''", "= ''")
        ]
        rows = "\n".join([f"SELECT {', '.join(texts)}", *clauses])
        found = self.rows(f"SELECT {', '.join(counts)} FROM ({rows}) AS some_rows")[0]
        return {
            name: f"NULLIF({value}, '')" if found[2 * number + 1] else value
            for number, (name, value) in enumerate(values.items())
            if found[2 * number]
        }


def by_schema(backend: DatabaseBackend, conn) -> dict[str, Tables]:
    """Every table of a database. The schema in use has no name, and comes first."""
    schemas: dict[str, list[TableInfo]] = defaultdict(list)
    for info in backend.read_tables(conn):
        schemas[info.name.rpartition(".")[0]].append(info)
    return {name: Tables(backend, conn, schemas[name]) for name in sorted(schemas)}


def last_name(table: str) -> str:
    """``sales.Orders`` is ``orders`` for the search."""
    return table.rpartition(".")[2].lower()

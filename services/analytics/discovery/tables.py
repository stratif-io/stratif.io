"""The tables of a database, and what it takes to write a query on them."""

import contextlib
import re
from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from itertools import batched

from services.analytics.backends._utils import infer_type
from services.analytics.backends.base import ColumnInfo, DatabaseBackend, TableInfo

# Enough rows to know what a column holds, and few enough to read them at once.
FIRST_ROWS = 10_000
# A list as short as the countries is worth a filter. A longer one is a text.
MANY_VALUES = 250
# What goes in one query. A warehouse needs about half a second for any of them.
MANY_QUESTIONS = 50
MANY_SAMPLES = 10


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

    def text(self, column: str) -> str:
        """Its values as texts. One with others inside is a JSON: Databricks makes no
        text of the VARIANT that holds an object."""
        value = self[column]
        if self.is_nested(column):
            value = self._backend.nested(value)
        return self._backend.cast_to_text(value)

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

    def is_nested(self, column: str) -> bool:
        """Whether its values have others inside, each with a name."""
        kinds = ("json", "struct", "map", "variant", "object")
        return column in self and self.sql_type_of(column).startswith(kinds)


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

    def after(self, prefix: str) -> "Tables":
        """Those whose names start with it, by the rest of their names."""
        mine = Tables(self.backend, self.conn, [])
        mine._infos = {
            name.removeprefix(prefix): info
            for name, info in self._infos.items()
            if name.startswith(prefix)
        }
        return mine

    def rows(self, query: str) -> list[tuple]:
        return self.backend.execute(self.conn, query, None)

    def answers(self, questions: Iterable[str]) -> list[tuple]:
        """The row of each question, such as ``COUNT(*) FROM orders``, many at a time."""
        found = []
        for some in batched(questions, MANY_QUESTIONS):
            numbered = (
                f"SELECT {n} AS n, {question}" for n, question in enumerate(some)
            )
            rows = self.rows("\nUNION ALL\n".join(numbered))
            found += [row[1:] for row in sorted(rows, key=lambda row: row[0])]
        return found

    def forget_unreadable(self) -> list[str]:
        """Leaves out what gives an error: a view on a table that is gone, or a column
        that makes no text, such as a VECTOR of Snowflake."""
        # The widest first: its columns give their types to those of the others.
        by_width = sorted(self, key=lambda name: -len(self._infos[name].columns))
        for some in batched(by_width, MANY_SAMPLES):
            # One that gives an error leaves the others for later, one by one.
            with contextlib.suppress(Exception):
                self._read(some)
        left_out = []
        for name in list(self):
            try:
                self.sample(name)
            except Exception:
                # This gives an error too, when the database is what does not answer.
                self.rows("SELECT 1")
                left_out += self._forget_in(name)
                # Without a table to read, the reason is worth more than their names.
                if not self:
                    raise
        return left_out

    def _forget_in(self, name: str) -> list[str]:
        """The names of the columns that give an error, or else the one of the table."""
        info = self._infos[name]
        with contextlib.suppress(Exception):
            self.rows(f"SELECT 1 FROM {self.table(name, 't')} LIMIT 1")
            if readable := self._readable(info, info.columns):
                self._infos[name] = replace(info, columns=readable)
                self._read([name])
                left_out = [one.name for one in info.columns if one not in readable]
                return [f"{info.name}.{column}" for column in left_out]
        del self._infos[name]
        return [info.name]

    def _readable(self, info: TableInfo, columns: list[ColumnInfo]) -> list[ColumnInfo]:
        """Those that give no error, by halves: a table can have hundreds of them."""
        name, half = last_name(info.name), len(columns) // 2
        self._infos[name] = replace(info, columns=columns)
        try:
            self._read([name])
            return columns
        except Exception:
            if not half:
                return []
        first, last = columns[:half], columns[half:]
        return [*self._readable(info, first), *self._readable(info, last)]

    def sample(self, name: str) -> dict[str, Sample]:
        """What each column of a table holds, read once."""
        if name not in self._samples:
            self._read([name])
        return self._samples[name]

    def _read(self, names: Sequence[str]) -> None:
        free = {name: said for name in names if (said := self._for_free(name))}
        self._samples |= free
        names = [name for name in names if name not in free]
        width = len(self._infos[names[0]].columns) if names else 0
        found = self.answers(self._reads(name, width) for name in names)
        for name, said in zip(names, found, strict=True):
            self._samples[name] = {
                column: Sample(*said[4 * number : 4 * number + 4])
                for number, column in enumerate(self.table(name, "t"))
            }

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

    def _reads(self, name: str, width: int) -> str:
        """The question of a sample. It has as many answers as the widest table."""
        table = self.table(name, "t")
        texts, reads = [], []
        for number, column in enumerate(table):
            texts.append(f"{table.text(column)} AS c{number}")
            reads += [
                read.format(f"c{number}")
                for read in ("COUNT({})", "COUNT(DISTINCT {})", "MIN({})", "MAX({})")
            ]
        reads += ["NULL"] * (4 * width - len(reads))
        rows = f"SELECT {', '.join(texts)} FROM {table} LIMIT {FIRST_ROWS}"
        return f"{', '.join(reads)} FROM ({rows}) AS some_rows"

    def is_unique(self, name: str, column: str) -> bool:
        return (name, column) in self.unique([(name, column)])

    def unique(self, columns: Iterable[tuple[str, str]]) -> set[tuple[str, str]]:
        """Those that never have the same value twice, in the whole of their table."""
        seem, unsure = set(), []
        for name, column in dict.fromkeys(columns):
            sample = self.sample(name)[column]
            if sample.values == sample.filled:
                seem.add((name, column))
                if sample.filled >= FIRST_ROWS and (name, column) not in self._doubles:
                    unsure.append((name, column))
        doubles = self.answers(self._doubles_of(*one) for one in unsure)
        self._doubles |= {
            one: bool(n) for one, (n,) in zip(unsure, doubles, strict=True)
        }
        return {one for one in seem if not self._doubles.get(one)}

    def _doubles_of(self, name: str, column: str) -> str:
        table = self.table(name, "t")
        return (
            f"COUNT(*) FROM (SELECT {table[column]} FROM {table} "
            f"WHERE {table[column]} IS NOT NULL "
            "GROUP BY 1 HAVING COUNT(*) > 1 LIMIT 1) AS doubles"
        )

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

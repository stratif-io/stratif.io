"""The tables of a database, and what it takes to write a query on them."""

from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping

from services.analytics.backends._utils import infer_type
from services.analytics.backends.base import DatabaseBackend, TableInfo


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

    def __iter__(self) -> Iterator[str]:
        return iter(self._columns)

    def __len__(self) -> int:
        return len(self._columns)

    def __getitem__(self, column: str) -> str:
        mark = self._backend.identifier_quote_char
        name = self._columns[column].name.replace(mark, mark * 2)
        return f"{self.alias}.{mark}{name}{mark}"

    def type_of(self, column: str) -> str:
        """``string``, ``number``, ``boolean`` or ``timestamp``."""
        return infer_type(self._columns[column].type)


class Tables:
    """The tables of one schema."""

    def __init__(self, backend: DatabaseBackend, conn, infos: Iterable[TableInfo]):
        self.backend = backend
        self._conn = conn
        self._infos = {_last(info.name).lower(): info for info in infos}

    def __contains__(self, name: str) -> bool:
        return name in self._infos

    def __iter__(self) -> Iterator[str]:
        return iter(self._infos)

    def __len__(self) -> int:
        return len(self._infos)

    def table(self, name: str, alias: str) -> Table:
        return Table(self._infos[name], alias, self.backend)

    def rows(self, query: str) -> list[tuple]:
        return self.backend.execute(self._conn, query, None)

    def select(self, columns: dict[str, str], *clauses: str) -> str:
        """A query that people can read and change: one column per line."""
        mark = self.backend.identifier_quote_char
        lines = ",\n".join(
            f"  {value} AS {mark}{name}{mark}" for name, value in columns.items()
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


def _last(name: str) -> str:
    return name.rpartition(".")[2]

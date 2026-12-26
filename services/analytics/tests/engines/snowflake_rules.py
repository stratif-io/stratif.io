"""What a real Snowflake refuses, and fakesnow runs.

fakesnow translates the SQL to DuckDB, which accepts more. These rules come from the
reference of Snowflake: a query that breaks one fails here as it would there.
"""

from collections.abc import Iterator
from functools import cache

import pytest
import sqlglot
from fakesnow.cursor import FakeSnowflakeCursor
from fakesnow.variables import Variables
from snowflake.connector.errors import ProgrammingError
from sqlglot import exp


def enforce(patched: pytest.MonkeyPatch) -> None:
    run = FakeSnowflakeCursor.execute

    def execute(self, command, params=None, **kwargs):
        # With values, the driver writes "%s" for each of them and "%%" for a "%".
        sql = command.replace("%s", "?").replace("%%", "%") if params else command
        refusals = refused(sql)
        if paths := paths_in_columns(sql):
            run(self, TEXTS)
            refusals = [*refusals, *_paths_in_texts(paths, self.fetchall())]
        if refusals:
            raise ProgrammingError(f"SQL compilation error: {refusals[0]}")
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
        for rule in (_steps_that_read_themselves, _intervals_alone)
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


TEXTS = """
    SELECT table_name, column_name FROM information_schema.columns
    WHERE data_type = 'TEXT' AND table_schema = current_schema()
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


def _paths_in_texts(
    paths: set[tuple[str, str]], texts: list[tuple[str, str]]
) -> Iterator[str]:
    """A path reads a VARIANT, an OBJECT or an ARRAY, and not a text.

    https://docs.snowflake.com/en/sql-reference/functions/get_path
    """
    for _, column in paths.intersection(texts):
        yield f"Invalid argument types for function 'GET': (VARCHAR) in {column}"

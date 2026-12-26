"""What a real Snowflake refuses, and fakesnow runs.

fakesnow translates the SQL to DuckDB, which accepts more. These rules come from the
reference of Snowflake: a query that breaks one fails here as it would there.
"""

from collections.abc import Iterator
from functools import cache

import pytest
import sqlglot
from fakesnow.cursor import FakeSnowflakeCursor
from snowflake.connector.errors import ProgrammingError
from sqlglot import exp


def enforce(patched: pytest.MonkeyPatch) -> None:
    run = FakeSnowflakeCursor.execute

    def execute(self, command, params=None, **kwargs):
        # With values, the driver writes "%s" for each of them and "%%" for a "%".
        sql = command.replace("%s", "?").replace("%%", "%") if params else command
        if refusals := refused(sql):
            raise ProgrammingError(f"SQL compilation error: {refusals[0]}")
        return run(self, command, params, **kwargs)

    patched.setattr(FakeSnowflakeCursor, "execute", execute)


@cache
def refused(sql: str) -> list[str]:
    return [
        refusal
        for statement in sqlglot.parse(sql, read="snowflake")
        if statement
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

"""A database that nobody described.

People are the rows of a table ("customers") or, without one, the values of a column
("user_id"). An action is a date that leads to a person, whatever the number of tables
in between, or a row of a table that names its actions ("events"). All of it is guessed,
so all of it is asked: the first answer is only a proposal.
"""

from collections.abc import Iterator

from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.unknown.actions import ask_actions
from services.analytics.discovery.unknown.base import Base
from services.analytics.discovery.unknown.people import Crowd, ask_people, leave_out
from services.analytics.discovery.unknown.query import Query

MANY_FILTERS = 6
# As many people cannot do more than 5% of everything each.
BUSIEST = 20


def find(tables: Tables, ask: Ask) -> Found | None:
    unread = tables.forget_unreadable()
    base = Base(tables)
    people = ask_people(base, ask)
    actions = ask_actions(base, people, ask) if people else []
    if not people or not actions:
        return None
    query = Query(base, people, actions)
    crowd = _crowd(tables, query.write())
    lost = sum(action.count for action in actions) - crowd.actions
    lists = [one.name for one in query.properties if one.type != "number"]
    return Found(
        query=query.write(leave_out(base, people, crowd, ask)),
        properties=query.properties,
        filters=lists[:MANY_FILTERS],
        notes=[*_unread(unread), *_lost(lost)],
    )


def _crowd(tables: Tables, query: str) -> Crowd:
    rows = tables.rows(
        f"SELECT {tables.quoted('user_id')}, COUNT(*), SUM(COUNT(*)) OVER (), "
        f"COUNT(*) OVER () FROM (\n{query}\n) AS everybody "
        f"GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT {BUSIEST}"
    )
    actions, people = rows[0][2:] if rows else (0, 0)
    return Crowd(int(actions), people, {who: count for who, count, *_ in rows})


def _unread(names: list[str]) -> Iterator[str]:
    """The tables, and the columns: ``products.shape``."""
    if len(names) == 1:
        yield f"{names[0]} cannot be read, and is left out."
    elif names:
        yield f"These cannot be read, and are left out: {', '.join(names)}."


def _lost(rows: int) -> Iterator[str]:
    if rows == 1:
        yield "1 row leads to nobody, and is left out."
    elif rows > 1:
        yield f"{rows:,} rows lead to nobody, and are left out."

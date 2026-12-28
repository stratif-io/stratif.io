"""What people do: the dates of a table, or the rows of a table that names them."""

from collections.abc import Iterator
from dataclasses import dataclass

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.unknown import names
from services.analytics.discovery.unknown.base import Base
from services.analytics.discovery.unknown.people import People

# Up to this number, each kind of row is an action: "door log in", "door log out".
MANY_KINDS = 8


@dataclass(frozen=True)
class Action:
    table: str
    when: str
    label: str
    count: int
    # The column that tells the kinds of rows apart, and one of them.
    kind: str = ""
    value: str = ""
    # Or none of these: the rows without a kind, or with a rare one.
    others_than: tuple[str, ...] = ()
    # The column that names each row, in a table of events.
    named_by: str = ""
    is_sure: bool = True

    @property
    def id(self) -> str:
        return f"{self.table}.{self.when}" + (f"={self.value}" if self.kind else "")


def ask_actions(base: Base, people: People, ask: Ask) -> list[Action]:
    tables = [name for name in _tables(base, people) if base.dates(name)]
    base.count_together(
        (name, condition)
        for name in tables
        for condition in ("", *(base.happened(name, when) for when in base.dates(name)))
    )
    actions = {
        action.id: action
        for name in tables
        for action in _actions_of(base, name, people)
        if action.count
    }
    if not actions:
        return []
    # A table of events was made for this. The rest can be added to it.
    named = [action.id for action in actions.values() if action.named_by]
    sure = [action.id for action in actions.values() if action.is_sure]
    options = [
        Option(value=id, label=action.label, detail=f"{action.count:,}")
        for id, action in actions.items()
    ]
    guess = named or sure or list(actions)
    chosen = ask.several("actions", "What do they do?", options, guess)
    return [actions[id] for id in chosen]


def _tables(base: Base, people: People) -> Iterator[str]:
    """Those that lead to people, starting with their own."""
    if people.table:
        yield people.table
    for name in base.tables:
        leads = name in people.paths or (
            not people.table and people.column in base.table(name)
        )
        if name != people.table and leads and not names.is_technical(base.nouns[name]):
            yield name


def _actions_of(base: Base, name: str, people: People) -> Iterator[Action]:
    dates, said = list(base.dates(name)), base.nouns[name]
    table, rows = base.table(name), base.count(name)
    if named_by := _name_column(base, name):
        label = f"{table.info.name}, by {table.name_of(named_by)}"
        count = base.count(name, base.happened(name, dates[0]))
        yield Action(name, dates[0], label, count, named_by=named_by)
        return
    for when in dates:
        real, happened = table.name_of(when), base.happened(name, when)
        is_sure = not names.is_sent(said) and not names.is_afterthought(real)
        count = base.count(name, happened)
        kind = _kind_column(base, name, when) if name != people.table else None
        if kind:
            kinds = dict(base.values(name, kind, MANY_KINDS, happened))
            for value, of_kind in kinds.items():
                label = f"{said} {value}"
                yield Action(name, when, label, of_kind, kind, value, is_sure=is_sure)
            others, others_than = count - sum(kinds.values()), tuple(kinds)
            yield Action(
                name, when, said, others, kind, others_than=others_than, is_sure=is_sure
            )
            continue
        # A second date that every row has is not one more thing that people did.
        is_new = when == dates[0] or (count < rows and name != people.table)
        label = names.action(said, real)
        yield Action(name, when, label, count, is_sure=is_sure and is_new)


def _name_column(base: Base, name: str) -> str | None:
    table, sample = base.table(name), base.tables.sample(name)
    return next(
        (
            column
            for column in table
            if table.type_of(column) == "string"
            and sample[column].values > 1
            and names.names_the_action(base.nouns[name], table.name_of(column))
        ),
        None,
    )


def _kind_column(base: Base, name: str, when: str) -> str | None:
    """A status is the one of today, unless the date says when it changed."""
    sample, is_first = base.tables.sample(name), when == next(iter(base.dates(name)))
    for column in base.table(name):
        is_kind = is_first and column in names.KINDS
        is_changed = when.startswith(f"{column}_chang")
        if (is_kind or is_changed) and 1 < sample[column].values <= MANY_KINDS:
            return column
    return None

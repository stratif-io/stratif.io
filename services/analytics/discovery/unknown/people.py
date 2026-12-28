"""Who the people are, and who does not count."""

from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.tables import Sample
from services.analytics.discovery.unknown import names
from services.analytics.discovery.unknown.base import Base
from services.analytics.discovery.unknown.links import Link

MANY_ROLES = 8
# Somebody who does more than this alone is a shared account, a robot, or a big client.
SHARE = 0.05
# A group with more people than this, and than 5% of them, is never left out by itself:
# in a tool for teams, the admins are those who pay.
FEW = 5


@dataclass(frozen=True)
class People:
    """The rows of a table, or the values of a column that the other tables have."""

    table: str
    column: str
    # From each table that leads to them.
    paths: dict[str, list[Link]] = field(default_factory=dict)


@dataclass(frozen=True)
class Crowd:
    """How much they do, together and one by one."""

    actions: int
    people: int
    # Those who do the most, with their number of actions.
    busiest: dict[str, int]


def ask_people(base: Base, ask: Ask) -> People | None:
    found = {people.table or people.column: people for people in _crowds(base)}
    if not found:
        return None
    base.count_together((one.table, "") for one in found.values() if one.table)
    options = [
        Option(value=name, label=name, detail=_detail(base, people))
        for name, people in found.items()
    ]
    return found[ask.one("people", "Who are the people?", options)]


def _crowds(base: Base) -> list[People]:
    """The tables that many others lead to, the likeliest first, then the columns."""
    dated = {name for name in base.tables if base.dates(name)}
    crowds = []
    for name, paths in base.links.paths().items():
        said, key = base.nouns[name], str(base.links.key(name))
        near = sum(table in dated and len(path) == 1 for table, path in paths.items())
        is_named = said in names.PEOPLE
        is_likely = near > 1 or (is_named and (near or name in dated))
        if is_likely:
            rank = names.PEOPLE.index(said) if is_named else 0
            crowds.append((not is_named, -near, rank, People(name, key, paths)))
    crowds.sort(key=lambda crowd: crowd[:3])
    # With two rows for one person, what they do would count twice.
    unique = base.tables.unique((one.table, one.column) for *_, one in crowds)
    tables = [one for *_, one in crowds if (one.table, one.column) in unique]
    linked = {table for people in tables for table in people.paths}
    columns = Counter(
        column
        for name in dated - linked
        for column in base.table(name)
        if names.is_identity(base.table(name).name_of(column))
    )
    return tables + [People("", column) for column, _ in columns.most_common()]


def _detail(base: Base, people: People) -> str:
    if people.table:
        return f"{base.count(people.table):,} rows"
    return "in " + ", ".join(
        name for name in base.tables if people.column in base.table(name)
    )


def leave_out(base: Base, people: People, crowd: Crowd, ask: Ask) -> str:
    """SQL condition: the staff, the tests and the shared accounts.

    We only answer for the few whose name says it. The others are proposed.
    """
    groups = [*_groups(base, people), *_busiest(base, people, crowd)]
    if not groups:
        return ""
    chosen = ask.several(
        "left_out",
        "Who does not count?",
        [option for option, _, _ in groups],
        [option.value for option, _, is_sure in groups if is_sure],
        optional=True,
    )
    return " OR ".join(sql for option, sql, _ in groups if option.value in chosen)


def _groups(base: Base, people: People) -> Iterator[tuple[Option, str, bool]]:
    """What a table says of its people: ``is_test``, or the values of ``role``."""
    if not people.table:
        return
    person, sample = base.table(people.table, "p"), base.tables.sample(people.table)
    everybody = base.count(people.table)
    few = max(FEW, SHARE * everybody)
    for column in person:
        name, kind = person.name_of(column), person.type_of(column)
        said = " ".join(names.words(name))
        text = person.text(column)
        if names.is_not_counted(said) and _is_yes_or_no(kind, sample[column]):
            yes = person[column] if kind == "boolean" else f"{person[column]} = 1"
            # A group that is everybody would leave nobody.
            if 0 < (count := base.count(people.table, yes, "p")) < everybody:
                option = Option(value=column, label=said, detail=_people(count))
                yield option, yes, count <= few
        if kind == "string" and names.is_email(name):
            of_test = _says_test(text)
            known = base.count(people.table, f"{person[column]} IS NOT NULL", "p")
            # In a sample, everybody was invented: it would leave nobody.
            if 0 < (count := base.count(people.table, of_test, "p")) < known:
                label = f"{said} of a test"
                option = Option(value=column, label=label, detail=_people(count))
                yield option, of_test, count <= few
        is_list = 1 < sample[column].values <= MANY_ROLES
        if kind == "string" and names.is_role(name) and is_list:
            for value, count in base.values(people.table, column, MANY_ROLES):
                option = Option(
                    value=f"{column}={value}",
                    label=f"{said}: {value}",
                    detail=_people(count),
                )
                sql = f"{text} = {base.write.text(value)}"
                yield option, sql, names.is_not_counted(value) and count <= few


def _is_yes_or_no(kind: str, seen: Sample) -> bool:
    """Many engines write 0 and 1. A date or a score says neither yes nor no."""
    is_flag = seen.values <= 2 and {seen.low, seen.high} <= {"0", "1"}
    return kind == "boolean" or (kind == "number" and is_flag)


def _says_test(email: str) -> str:
    patterns = ("test%", "%+test%", "%@test.%", "%@example.%")
    return " OR ".join(f"LOWER({email}) LIKE '{pattern}'" for pattern in patterns)


def _busiest(
    base: Base, people: People, crowd: Crowd
) -> Iterator[tuple[Option, str, bool]]:
    """Somebody who does a large part of everything, alone."""
    if crowd.people * SHARE < 2:
        return
    who = f"a.{base.tables.quoted('person')}"
    if people.table:
        who = base.write.cast_to_text(base.table(people.table, "p")[people.column])
    for person, count in crowd.busiest.items():
        if count <= SHARE * crowd.actions:
            return
        option = Option(
            value=f"person={person}",
            label=f"The person {person}",
            detail=f"{count / crowd.actions:.0%} of all the actions",
        )
        yield option, f"{who} = {base.write.text(person)}", False


def _people(count: int) -> str:
    return f"{count:,} {'person' if count == 1 else 'people'}"

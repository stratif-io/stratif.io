"""The days that a question needs, written where BigQuery looks for them.

A query costs what it reads. BigQuery leaves out a partition, or a daily table, when a
constant excludes it where the table is read. A page says its period elsewhere: ``FROM
events WHERE timestamp >= ?``. So it is read there, and written here.

People can write ``@first_day`` and ``@last_day`` in their own query, for a table that is
cut by something else than the date of the events. There is a day more on each side: the
days of a table are often those of another time zone.
"""

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta

A_DAY = timedelta(days=1)
# Far enough to be everything, and people can still count a few days from there.
EVER = ("1000-01-01", "9000-01-01")

_WORD = re.compile(
    r"""(?P<aside>--[^\n]*|\#[^\n]*|/\*.*?\*/|\s+)
    |(?P<text>'''(?:[^\\]|\\.)*?'''|\"""(?:[^\\]|\\.)*?\"""
        |'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")
    |(?P<period>@in_period\((?P<column>[^()]*)\)|@(?:first|last)_day\b)
    |(?P<name>`[^`]*`|\w+)
    |(?P<sign>[<>]=?|.)""",
    re.VERBOSE | re.DOTALL,
)
_CLAUSES = {
    *("SELECT", "FROM", "WHERE", "GROUP", "HAVING", "QUALIFY", "WINDOW", "ORDER"),
    *("LIMIT", "ON", "USING", "UNION", "INTERSECT", "EXCEPT"),
}
_JOINS = {"JOIN", "LEFT", "RIGHT", "FULL", "INNER", "CROSS"}
_MOMENT = r"(?:(\w+) \. )?TIMESTAMP"
_VALUE = r"(?:(?:TIMESTAMP|DATETIME|DATE) )?(?:\( )?(\?\d+|'[^']*')(?: \))?"
_SINCE_OR_UNTIL = re.compile(
    rf"(?:{_MOMENT}|DATE \( {_MOMENT} \)) (<=?|>=?) {_VALUE}",
)
_BETWEEN = re.compile(rf"{_MOMENT} BETWEEN {_VALUE} AND {_VALUE}")
# What our events are called here, then their number: no name has a space.
_OURS = "OUR EVENTS "
_DAY = re.compile(r"(\d{4}-\d\d-\d\d)(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?)?")


def in_period(column: str) -> str:
    """The place of a condition on a date, that ``written`` fills."""
    return f"@in_period({column})"


def written(query: str, params: Sequence[object]) -> str:
    """The query, with the days that it asks for where they were waited for."""
    found = list(_WORD.finditer(query))
    if not any(one["period"] for one in found):
        return query
    copies = _copies(found)
    words = _words(found, copies)
    days: dict[int, tuple[date | None, date | None]] = {}
    for number, copy in enumerate(copies):
        days |= dict.fromkeys(copy, _days_of(number, words, params))

    def write(position: int, one: re.Match) -> str:
        if not one["period"]:
            return one[0]
        first, last = days.get(position, (None, None))
        if column := one["column"]:
            return _condition(column, first, last)
        if one[0] == "@first_day":
            return f"'{first or EVER[0]}'"
        return f"'{last or EVER[1]}'"

    return "".join(write(position, one) for position, one in enumerate(found))


def _condition(column: str, first: date | None, last: date | None) -> str:
    """A text is read as a date, a datetime or a timestamp: what the column is."""
    if not (first or last):
        # The same rows as without it. A table can refuse a query that has no filter.
        return f"({column} >= '0001-01-01' OR {column} IS NULL)"
    since = [f"{column} >= '{first}'"] if first else []
    until = [f"{column} < '{last + A_DAY}'"] if last else []
    return " AND ".join(since + until)


@dataclass
class _Select:
    """A SELECT, or what is between two parentheses."""

    clause: str = ""
    # The name of the events, each time that it reads them. None when we are not sure.
    reads: list[str | None] = field(default_factory=list)
    # What it wants of its rows. All of it, unless there is an OR.
    wants: list[list[str]] = field(default_factory=lambda: [[]])
    is_choice: bool = False
    is_between: bool = False

    def take(self, word: str) -> None:
        if self.clause == "WHERE":
            self.wants[-1].append(word)

    def period_of(
        self, name: str | None, params: Sequence[object]
    ) -> tuple[date | None, date | None]:
        first = last = None
        for want in self.wants if name and not self.is_choice else []:
            text = " ".join(want)
            if found := _BETWEEN.fullmatch(text):
                owner, since, until = found.groups()
            elif found := _SINCE_OR_UNTIL.fullmatch(text):
                owner, sign, value = found[1] or found[2], found[3], found[4]
                since, until = (value, None) if sign[0] == ">" else (None, value)
            else:
                continue
            if owner in (None, name):
                first = _day(since, params) or first
                last = _day(until, params) or last
        return first and first - A_DAY, last and last + A_DAY


def _day(value: str | None, params: Sequence[object]) -> date | None:
    if not value:
        return None
    said = value[1:-1]
    if value[0] == "?":
        number = int(value[1:])
        said = str(params[number]) if number < len(params) else ""
    found = _DAY.fullmatch(said)
    return date.fromisoformat(found[1]) if found else None


def _copies(found: Sequence[re.Match]) -> list[range]:
    """Where our events are: their query, from one parenthesis to the other."""
    copies: list[range] = []
    opened: list[int] = []
    ours: set[int] = set()
    for position, one in enumerate(found):
        if one[0] == "(":
            opened.append(position)
        elif one["column"] and opened:
            ours.add(opened[-1])
        elif one[0] == ")" and opened:
            first = opened.pop()
            if first in ours:
                copies.append(range(first, position + 1))
    return copies


def _days_of(
    copy: int, words: list[str], params: Sequence[object]
) -> tuple[date | None, date | None]:
    """What is asked of these events, there or under the name that they are given."""
    name = f"{_OURS}{copy}"
    before = " ".join(words[: words.index(name)])
    if before.endswith(("EVENTS AS", "EVENTS AS ( SELECT * FROM")):
        name = "EVENTS"
    return _asked(name, words, params)


def _asked(
    events: str, words: list[str], params: Sequence[object]
) -> tuple[date | None, date | None]:
    """The longest period of the places that read these events, or nothing."""
    periods = [
        select.period_of(name, params)
        for select in _selects(words, events)
        for name in select.reads
    ]
    starts = [first for first, _ in periods]
    ends = [last for _, last in periods]
    return (
        min(filter(None, starts)) if starts and all(starts) else None,
        max(filter(None, ends)) if ends and all(ends) else None,
    )


def _words(found: Sequence[re.Match], copies: list[range]) -> list[str]:
    """The query in capitals, each ``?`` with its number, and our events as one word."""
    words: list[str] = []
    params = 0
    names = {copy[0]: f"{_OURS}{number}" for number, copy in enumerate(copies)}
    inside = {position for copy in copies for position in copy}
    for position, one in enumerate(found):
        if position in names:
            words.append(names[position])
        if position in inside or one["aside"]:
            continue
        if one["text"]:
            words.append(f"'{one[0].strip(one[0][0])}'")
        elif one["name"]:
            words.append(one[0].strip("`").upper())
        elif one[0] == "?":
            words.append(f"?{params}")
            params += 1
        else:
            words.append(one[0])
    return words


def _selects(words: list[str], events: str) -> Iterator[_Select]:
    stack = [_Select()]
    for position, word in enumerate(words):
        if word in (")", "END") and len(stack) > 1:
            yield stack.pop()
        if word == "SELECT" and stack[-1].clause:
            yield stack.pop()
            stack.append(_Select())
        *around, here = stack
        for one in around:
            one.take(word)
        if word == "AND" and here.clause == "WHERE" and not here.is_between:
            here.wants.append([])
        elif word == "OR" and here.clause == "WHERE":
            here.is_choice = True
        elif word in _CLAUSES:
            here.clause = word
        elif word == "JOIN":
            here.clause = "FROM"
        else:
            here.take(word)
            here.is_between = word == "BETWEEN" or here.is_between and word != "AND"
            if word == events:
                here.reads += _reading(words, position, here.clause)
        if word in ("(", "CASE"):
            stack.append(_Select())
    yield from stack


def _reading(words: list[str], position: int, clause: str) -> Iterator[str | None]:
    """What the query calls the events that it reads here: ``FROM events AS e``."""
    before = words[position - 1] if position else ""
    after = [*words[position + 1 : position + 3], "", ""]
    is_defined = after[0] == "AS" and after[1].startswith(("(", _OURS))
    if after[0] == "." or before in (".", "AS") or is_defined:
        return
    if clause != "FROM" or before not in ("FROM", "JOIN", ","):
        yield None
        return
    alias = after[1] if after[0] == "AS" else after[0]
    is_name = re.fullmatch(r"[A-Z_]\w*", alias) and alias not in _CLAUSES | _JOINS
    yield alias if is_name else words[position]

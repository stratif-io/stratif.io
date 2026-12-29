"""The people of a thread, as SQL. Each line keeps a part of the one above.

A line is a step of a query, with one row per person: who, and the moment from which
"next" counts. It reads the line above and the events once, so that a long thread stays
cheap even where a step is computed again each time that it is read. Above the first
stitch there is everybody, who is in the events already: it is only a step when somebody
asks for it.

The last lines also have the people to compare with, those that a stitch did not keep:
``line_kept`` is 1 for the people of the thread and 0 for these others.

These columns are next to those of the events: their names start with ``line_``, as no
other does.
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace

from fastapi import HTTPException

from services.analytics.analyses import ANALYSES
from services.analytics.analyses.asked import Asked
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.threads.stitches import (
    Behind,
    Came,
    Did,
    Is,
    Often,
    Once,
    Returned,
    Stitch,
    Stopped,
)

_FIRST = "MIN(timestamp)"


@dataclass(frozen=True)
class Line:
    db: AnalyticsDatabase
    # SQL condition: this event is on the page.
    page: str
    # The same, once the thread has chosen some days: this event counts.
    within: str
    # What is written after FROM, and the first word of the name of each step.
    events: str = "events"
    word: str = "line"
    number: int = 0
    # The events already sewn, in their order.
    path: tuple[str, ...] = ()
    # Has the column ``line_kept``.
    split: bool = False
    # The SQL of this line, after those of the lines above. Everybody has none.
    steps: tuple[str, ...] = ()

    @property
    def name(self) -> str:
        return f"{self.word}_{self.number}"

    @property
    def since(self) -> str:
        """The moment of the last event sewn, or the first moment of the person."""
        return f"line_since_{self.number}"

    @property
    def returned(self) -> str:
        """'yes' when the person came back on another day, or 'no'."""
        return f"line_returned_{self.number}"

    @property
    def with_events(self) -> str:
        """The people of this line with their events, as it is written after FROM.

        The events come first, as the larger side: ClickHouse keeps the other one in memory,
        BigQuery asks for this order, and its emulator would compute this line again for
        each event.
        """
        return f"{self.events} JOIN {self.name} ON user_id = line_person"

    @property
    def person(self) -> str:
        """Who did an event, among those that ``read`` gives."""
        return "line_person" if self.steps else "user_id"

    def read(self, within: str) -> str:
        """FROM and WHERE: the events of these people that are ``within``."""
        if self.steps:
            return f"FROM {self.with_events} WHERE {within}"
        return f"FROM {self.events} WHERE {within} AND user_id IS NOT NULL"

    def then(self, sql: str) -> "Line":
        return replace(self, steps=(*self.steps, self.db.step(self.name, sql)))


def lines(
    asked: Asked,
    stitches: Sequence[Stitch],
    *,
    events: str = "events",
    word: str = "line",
    compare: bool = True,
) -> Line:
    """The last line of a thread."""
    within = f"{asked.in_period} AND {asked.fits}"
    line = Line(asked.db, within, within, events, word)
    at = separates(stitches) if compare else None
    for number, stitch in enumerate(stitches):
        line = _sew(asked, line, stitch, split=number == at)
    return line if line.steps else _everybody(line)


def _everybody(line: Line) -> Line:
    return line.then(f"""
            SELECT
                user_id AS line_person,
                {_FIRST} AS {line.since},
                {_yes_or_no(_returned())} AS {line.returned}
            {line.read(line.within)}
            GROUP BY user_id
        """)


def separates(stitches: Sequence[Stitch]) -> int | None:
    """Which stitch separates the people of a thread from those to compare with.

    The last one. But without some people, what is left is still to compare with those
    that the stitch before did not keep.
    """
    at = [
        number
        for number, one in enumerate(stitches)
        if not (one.no and isinstance(one, Is | Came))
    ]
    return at[-1] if at else None


def _sew(asked: Asked, above: Line, stitch: Stitch, *, split: bool) -> Line:
    if isinstance(stitch, Behind) and not above.steps:
        above = _everybody(above)
    line = replace(above, number=above.number + 1, split=above.split or split)
    if isinstance(stitch, Came) and not stitch.no:
        line = replace(line, path=())
        return _in_these_days(asked, above, line, stitch, split=split)
    if isinstance(stitch, Behind):
        return _of_an_analysis(asked, above, line, stitch, split=split)
    since = above.since if above.steps else _FIRST
    condition = _keeps(asked, above, stitch)
    within, returned = above.within, _returned()
    if isinstance(stitch, Came) and above.within != above.page:
        # Not in some days: they are most often other days than those that count.
        within = above.page
        returned = _returned(f"CASE WHEN {above.within} THEN timestamp END")
    if isinstance(stitch, Did) and not stitch.no:
        line = replace(line, path=(*above.path, stitch.did))
        hit = _next(asked, above, stitch.did)
        since = f"COALESCE(MIN(CASE WHEN {hit} THEN timestamp END), {since})"
    if stitch.no:
        condition = f"NOT ({condition})"
    kept, having = "", f"HAVING {condition}"
    if split:
        kept, having = f", CASE WHEN {condition} THEN 1 ELSE 0 END AS line_kept", ""
    elif above.split:
        kept, having = ", line_kept", f"HAVING line_kept = 0 OR {condition}"
    known = [above.since] if above.steps else []
    known += ["line_kept"] if above.split else []
    return line.then(f"""
            SELECT
                {above.person} AS line_person,
                {since} AS {line.since},
                {_yes_or_no(returned)} AS {line.returned}{kept}
            {above.read(within)}
            GROUP BY {", ".join([above.person, *known])}
            {having}
        """)


def _in_these_days(
    asked: Asked, above: Line, line: Line, stitch: Came, *, split: bool
) -> Line:
    """A person can be on both sides: in these days, and in the others."""
    inside = asked.between(stitch.start, stitch.end)
    if not split:
        line = replace(line, within=f"{above.within} AND {inside}")
        return line.then(f"""
            SELECT
                {above.person} AS line_person,
                {_FIRST} AS {line.since},
                {_yes_or_no(_returned())} AS {line.returned}
            {above.read(line.within)}
            GROUP BY {above.person}
        """)
    side = f"CASE WHEN {inside} THEN 1 ELSE 0 END"
    line = replace(line, within=f"{above.within} AND {side} = line_kept")
    return line.then(f"""
            SELECT
                line_person,
                MIN(line_moment) AS {line.since},
                {_yes_or_no(_returned("line_moment"))} AS {line.returned},
                line_kept
            FROM (
                SELECT
                    {above.person} AS line_person,
                    timestamp AS line_moment,
                    {side} AS line_kept
                {above.read(above.within)}
            ) AS sides
            GROUP BY line_person, line_kept
        """)


def _keeps(asked: Asked, above: Line, stitch: Stitch) -> str:
    """SQL condition about all the events of a person."""
    match stitch:
        case Did(did=event, before=str(other)):
            first, end = [
                f"MIN(CASE WHEN {_next(asked, above, one)} THEN timestamp END)"
                for one in (event, other)
            ]
            # As one condition, that is never NULL: it can be turned into its opposite.
            return f"COALESCE(CASE WHEN {first} <= COALESCE({end}, {first}) THEN 1 END, 0) = 1"
        case Did(did=event):
            return f"{_times(_next(asked, above, event))} > 0"
        case Stopped():
            return f"{_times(went_on(asked, above))} = 0"
        case Is(property=name, value=value, step=True):
            that_time = f"timestamp = {above.since} AND event_name = {asked.value(above.path[-1])}"
            text = f"MIN(CASE WHEN {that_time} THEN {asked.text_of(name)} END)"
            return f"COALESCE({text}, '') = {asked.value(value or '')}"
        case Is(property=name, value=None, event=event):
            count = f"COUNT({_only(asked, event, asked.text_of(name))}) = 0"
            did = f"{_times(f'event_name = {asked.value(event)}')} > 0"
            return f"{count} AND {did}" if event else count
        case Is(property=name, value=value, event=event):
            text = _only(asked, event, asked.text_of(name))
            return f"{_times(f'{text} = {asked.value(value)}')} > 0"
        case Came(start=start, end=end, event=event):
            came = asked.between(start, end)
            if event:
                came = f"{came} AND event_name = {asked.value(event)}"
            return f"{_times(came)} > 0"
        case Returned():
            return _returned()
        case Often(days=days, event=event):
            day = _only(asked, event, "DATE(timestamp)")
            return f"COUNT(DISTINCT {day}) >= {asked.value(days)}"
        case Once():
            return "COUNT(*) = 1"
    raise NotImplementedError(stitch)


def _only(asked: Asked, event: str | None, said: str) -> str:
    """SQL: what an event says, or NULL when it is not the one that counts."""
    if not event:
        return said
    return f"CASE WHEN event_name = {asked.value(event)} THEN {said} END"


def _of_an_analysis(
    asked: Asked, above: Line, line: Line, stitch: Behind, *, split: bool
) -> Line:
    """Those who are behind a number: the line above says the rest, without the events.

    The analysis is a step of its own: in MariaDB, a WITH that is not alone in a step does
    not find the events. Its people are put under those of the line above, and a window
    marks who is in both. Every shorter way was tried on a million events:

    - ``IN (SELECT …)``: Snowflake only takes it in a WHERE.
    - A join: SQLite reads all these people again for each event.
    - ``GROUP BY``: PostgreSQL expects 200 people, then reads the events once for each.
    """
    chosen = f"{line.word}_chosen_{line.number}"
    steps = (*line.steps, line.db.step(chosen, _behind(asked, above, stitch)))
    is_there = "MAX(line_is_behind) OVER (PARTITION BY line_person)"
    return replace(line, steps=steps).then(f"""
            SELECT line_person, {line.since}, {line.returned}{", line_kept" if split else ""}
            FROM (
                SELECT
                    line_person,
                    {line.since},
                    {line.returned},
                    {f"1 - {is_there}" if stitch.no else is_there} AS line_kept
                FROM (
                    SELECT
                        line_person,
                        {above.since} AS {line.since},
                        {above.returned} AS {line.returned},
                        0 AS line_is_behind
                    FROM {above.name}
                    UNION ALL
                    SELECT user_id, {asked.db.as_timestamp("NULL")}, 'no', 1 FROM {chosen}
                ) AS line_and_chosen
            ) AS line_marked
            WHERE {line.since} IS NOT NULL{"" if split else " AND line_kept = 1"}
        """)


def _behind(asked: Asked, above: Line, stitch: Behind) -> str:
    """The query of an analysis, that ends with people instead of numbers."""
    analysis = ANALYSES.get(stitch.analysis)
    people = analysis.people.get(stitch.count) if analysis else None
    if not analysis or not people:
        name = f"{stitch.count!r} of {stitch.analysis!r}"
        raise HTTPException(400, f"There are no people behind {name}")
    # ClickHouse mixes up two steps that have the same name.
    events = "events" if above.events == "events" else "line_events"
    words = analysis.read(stitch.words, people)
    asked = asked.about(words, stitch.unit, stitch.filters, events)
    try:
        chosen = people.sql(asked, stitch.row)
    except ValueError as error:
        message = f"{analysis.name} has no row named {stitch.row!r}"
        raise HTTPException(400, message) from error
    steps = analysis.steps(asked)
    if events != "events":
        steps = f"{events} AS (SELECT * FROM {above.events}), {steps}"
    return f"WITH {steps} {chosen}"


def _returned(moment: str = "timestamp") -> str:
    """More than one day. To count them, PostgreSQL would sort every event."""
    return f"DATE(MIN({moment})) < DATE(MAX({moment}))"


def _yes_or_no(condition: str) -> str:
    return f"CASE WHEN {condition} THEN 'yes' ELSE 'no' END"


def went_on(asked: Asked, line: Line) -> str:
    """SQL condition: the event is another one, that comes after those of the thread."""
    return _since(line, is_another(asked, line.path))


def is_another(asked: Asked, events: Sequence[str]) -> str:
    """SQL condition: the event is none of these."""
    known = ", ".join(asked.value(event) for event in events)
    return f"event_name NOT IN ({known})" if known else "1 = 1"


def _next(asked: Asked, line: Line, event: str) -> str:
    """As in a funnel, the same moment counts: a page can send two events at once.

    An event that is already in the thread has to come after it: once is not twice.
    """
    after = ">" if event in line.path else ">="
    return _since(line, f"event_name = {asked.value(event)}", after)


def _since(line: Line, condition: str, after: str = ">=") -> str:
    """The condition, from the moment of the line on. Nobody did anything before theirs."""
    return (
        f"timestamp {after} {line.since} AND {condition}" if line.steps else condition
    )


def _times(condition: str) -> str:
    return f"SUM(CASE WHEN {condition} THEN 1 ELSE 0 END)"

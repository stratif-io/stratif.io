"""The people of a thread, as SQL. Each line keeps a part of the one above.

A line is a step of a query, with one row per person: who, and the moment from which
"next" counts. It reads the line above and the events once, so that a long thread stays
cheap even where a step is computed again each time that it is read.

The last lines also have the people to compare with, those that a stitch did not keep:
``line_kept`` is 1 for the people of the thread and 0 for these others.

These columns are next to those of the events: their names start with ``line_``, as no
other does.
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace

from services.analytics.analyses.asked import Asked
from services.analytics.threads.stitches import (
    Came,
    Did,
    Is,
    Once,
    Returned,
    Stitch,
    Stopped,
)


@dataclass(frozen=True)
class Line:
    # SQL condition: this event counts.
    within: str
    # What is written after FROM, and the first word of the name of each step.
    events: str = "events"
    word: str = "line"
    number: int = 0
    # The events already sewn, in their order.
    path: tuple[str, ...] = ()
    # Has the column ``line_kept``.
    split: bool = False
    # The SQL of this line, after those of the lines above.
    steps: tuple[str, ...] = ()

    @property
    def name(self) -> str:
        return f"{self.word}_{self.number}"

    @property
    def since(self) -> str:
        """The moment of the last event sewn, or the first moment of the person."""
        return f"line_since_{self.number}"

    @property
    def days(self) -> str:
        """On how many days the person came."""
        return f"line_days_{self.number}"

    @property
    def with_events(self) -> str:
        """The people of this line with their events, as it is written after FROM."""
        return f"{self.name} JOIN {self.events} ON user_id = line_person"

    def then(self, sql: str) -> "Line":
        return replace(self, steps=(*self.steps, f"{self.name} AS ({sql})"))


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
    line = Line(within, events, word)
    line = line.then(f"""
            SELECT
                user_id AS line_person,
                MIN(timestamp) AS {line.since},
                COUNT(DISTINCT DATE(timestamp)) AS {line.days}
            FROM {events}
            WHERE {within} AND user_id IS NOT NULL
            GROUP BY user_id
        """)
    splits = _splits(stitches) if compare else None
    for number, stitch in enumerate(stitches):
        line = _sew(asked, line, stitch, split=number == splits)
    return line


def _splits(stitches: Sequence[Stitch]) -> int | None:
    """The stitch whose others are worth comparing with.

    The last one. But without some people, what is left is still to compare with those
    that the stitch before did not keep.
    """
    kept = [n for n, stitch in enumerate(stitches) if not _takes_away(stitch)]
    return kept[-1] if kept else None


def _takes_away(stitch: Stitch) -> bool:
    return stitch.no and isinstance(stitch, Is | Came)


def _sew(asked: Asked, above: Line, stitch: Stitch, *, split: bool) -> Line:
    line = replace(above, number=above.number + 1, split=above.split or split)
    if isinstance(stitch, Came) and not stitch.no:
        line = replace(line, path=())
        return _in_these_days(asked, above, line, stitch, split=split)
    since, condition = above.since, _keeps(asked, above, stitch)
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
    return line.then(f"""
            SELECT
                line_person,
                {since} AS {line.since},
                COUNT(DISTINCT DATE(timestamp)) AS {line.days}{kept}
            FROM {above.with_events}
            WHERE {above.within}
            GROUP BY line_person, {above.since}{", line_kept" if above.split else ""}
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
                line_person,
                MIN(timestamp) AS {line.since},
                COUNT(DISTINCT DATE(timestamp)) AS {line.days}
            FROM {above.with_events}
            WHERE {line.within}
            GROUP BY line_person
        """)
    side = f"CASE WHEN {inside} THEN 1 ELSE 0 END"
    line = replace(line, within=f"{above.within} AND {side} = line_kept")
    return line.then(f"""
            SELECT
                line_person,
                MIN(line_moment) AS {line.since},
                COUNT(DISTINCT DATE(line_moment)) AS {line.days},
                line_kept
            FROM (
                SELECT line_person, timestamp AS line_moment, {side} AS line_kept
                FROM {above.with_events}
                WHERE {above.within}
            ) AS sides
            GROUP BY line_person, line_kept
        """)


def _keeps(asked: Asked, above: Line, stitch: Stitch) -> str:
    """SQL condition about all the events of a person."""
    match stitch:
        case Did(did=event):
            return f"{_times(_next(asked, above, event))} > 0"
        case Stopped():
            return f"{_times(went_on(asked, above))} = 0"
        case Is(property=name, value=None):
            return f"COUNT({asked.text_of(name)}) = 0"
        case Is(property=name, value=value):
            return f"{_times(f'{asked.text_of(name)} = {asked.value(value)}')} > 0"
        case Came(start=start, end=end):
            return f"{_times(asked.between(start, end))} > 0"
        case Returned():
            return "COUNT(DISTINCT DATE(timestamp)) > 1"
        case Once():
            return "COUNT(*) = 1"
    raise NotImplementedError(stitch)


def went_on(asked: Asked, line: Line) -> str:
    """SQL condition: the event is another one, that comes after those of the thread."""
    if not line.path:
        return f"timestamp >= {line.since}"
    known = ", ".join(asked.value(event) for event in line.path)
    return f"timestamp >= {line.since} AND event_name NOT IN ({known})"


def _next(asked: Asked, line: Line, event: str) -> str:
    """As in a funnel, the same moment counts: a page can send two events at once."""
    return f"timestamp >= {line.since} AND event_name = {asked.value(event)}"


def _times(condition: str) -> str:
    return f"SUM(CASE WHEN {condition} THEN 1 ELSE 0 END)"

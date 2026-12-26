"""What can be said of the people of a line. Each row is a stitch that can come next.

One query answers every look: the events are read once, whatever the number of looks.
"""

from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.chance import strength
from services.analytics.analyses.units import best_unit, day_of, last_day
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql, parse_date
from services.analytics.threads.lines import Line, lines, went_on
from services.analytics.threads.stitches import (
    Came,
    Did,
    Is,
    Once,
    Returned,
    Stitch,
    Stopped,
)

MOST = 100  # rows of a look, the most common first
# What sets people apart: they are this many at least, this much more often than the
# others, and this far from chance. Many values are compared: some look odd by chance.
ENOUGH, FAR, SURE = 5, 0.08, 2.6
MANY = 0.3  # of the people, when it is worth seeing that they did nothing else


@dataclass(frozen=True)
class Look:
    kind: str
    # SQL text: what an event says, or NULL when it says nothing.
    value: str
    # What keeps the people of a row. NULL is for those whose events all say nothing.
    stitch: Callable[[str | None], dict | None]
    property: str | None = None
    # The others have no such moment to compare with.
    alone: bool = False


@dataclass(frozen=True)
class Period:
    """The days that count at the end of a thread, when they are known."""

    start: date | None
    end: date | None

    @classmethod
    def of(cls, start: str | None, end: str | None, stitches: Sequence[Stitch]):
        starts, ends = [parse_date(start)], [parse_date(end)]
        for one in stitches:
            if isinstance(one, Came) and not one.no:
                starts.append(parse_date(one.start))
                ends.append(parse_date(one.end))
        return cls(
            max(map(day_of, filter(None, starts)), default=None),
            min(map(day_of, filter(None, ends)), default=None),
        )

    @property
    def days(self) -> int | None:
        return (self.end - self.start).days + 1 if self.start and self.end else None

    def part(self, unit: str, first: date) -> dict[str, str]:
        """The days of this week, this month... that are in the period."""
        start, end = max(first, self.start or first), last_day(unit, first)
        return {"from": str(start), "to": str(min(end, self.end or end))}


def follow(
    db: AnalyticsDatabase,
    stitches: Sequence[Stitch],
    start_date: str | None,
    end_date: str | None,
    filters: Mapping[str, str | None],
    properties: Sequence[str],
) -> dict:
    """The people at the end of a thread, and what can be said of them."""
    period = Period.of(start_date, end_date, stitches)
    unit = best_unit(period.days)
    asked = Asked(db, {}, start_date, end_date, filters, unit)
    line = lines(asked, stitches)
    # The last look has everybody, once. It is not always shown, but always asked.
    looks = [*_looks(asked, line, stitches, properties, period), _returned(line)]
    query, values = asked.query(_sql(line, looks))
    found: list[list[tuple]] = [[] for _ in looks]
    for number, *row in db.execute(query, values):
        found[number].append(tuple(row))

    people = sum(int(count) for _, count, *_ in found[-1])
    others = sum(int(count) for *_, count, _ in found[-1]) if line.split else 0
    if period.days == 1 or any(isinstance(one, Returned | Once) for one in stitches):
        looks.pop()
    shown = [
        _shown(look, rows, people, others)
        for look, rows in zip(looks, found, strict=False)
        if not look.property or any(value is not None for value, *_ in rows)
    ]
    _open_one(shown, stitches)
    sql = interpolate_sql(query, values)
    return {"people": people, "others": others, "looks": shown, "sql": sql}


def _looks(
    asked: Asked,
    line: Line,
    stitches: Sequence[Stitch],
    properties: Sequence[str],
    period: Period,
) -> Iterator[Look]:
    """What the thread does not say already."""
    has = {type(one) for one in stitches if not one.no}
    if Stopped not in has and not (Once in has and line.path):
        if line.path:
            value = f"CASE WHEN {went_on(asked, line)} THEN event_name END"
            yield Look(
                "next",
                value,
                lambda event: {"did": event} if event else {"stopped": True},
                alone=True,
            )
        else:
            yield Look("events", "event_name", lambda event: event and {"did": event})
    known = {one.property for one in stitches if isinstance(one, Is) and not one.no}
    for name in properties:
        if name not in known:
            yield Look(
                "property",
                asked.text_of(name),
                lambda value, name=name: {"is": name, "value": value},
                name,
            )
    if period.days != 1:
        yield Look(
            "time",
            asked.db.as_text(asked.unit_of_event),
            lambda day: period.part(asked.unit, day_of(day)),
            # The others of a month came in other months.
            alone=isinstance(stitches[-1], Came) if stitches else False,
        )


def _returned(line: Line) -> Look:
    return Look(
        "returned",
        f"CASE WHEN {line.days} > 1 THEN 'yes' ELSE 'no' END",
        lambda value: {"returned": True, **({} if value == "yes" else {"not": True})},
    )


def _sql(line: Line, looks: Sequence[Look]) -> str:
    numbers = " UNION ALL ".join(f"SELECT {n} AS line_look" for n in range(len(looks)))
    values = " ".join(
        f"WHEN line_look = {n} THEN {look.value}" for n, look in enumerate(looks)
    )
    return f"""
        WITH {", ".join(line.steps)},
        seen AS (
            SELECT DISTINCT
                line_person,
                {"line_kept" if line.split else "1"} AS kept,
                line_look AS look,
                CASE {values} END AS value
            FROM {line.with_events}
            CROSS JOIN ({numbers}) AS looks
            WHERE {line.within}
        ),
        known AS (
            SELECT
                kept,
                look,
                value,
                COUNT(value) OVER (PARTITION BY line_person, kept, look) AS said
            FROM seen
        ),
        counted AS (
            SELECT look, value, SUM(kept) AS people, SUM(1 - kept) AS others
            FROM known
            WHERE value IS NOT NULL OR said = 0
            GROUP BY look, value
        ),
        ranked AS (
            SELECT
                look,
                value,
                people,
                others,
                SUM(CASE WHEN people > 0 THEN 1 ELSE 0 END)
                    OVER (PARTITION BY look) AS number,
                ROW_NUMBER() OVER (
                    PARTITION BY look
                    ORDER BY people DESC, others DESC, value
                ) AS place
            FROM counted
        )
        SELECT look, value, people, others, number
        FROM ranked
        WHERE place <= {MOST}
    """


def _shown(look: Look, rows: Sequence[tuple], people: int, others: int) -> dict:
    told = []
    for value, count, rest, _ in rows:
        stitch = look.stitch(value)
        if int(count) and stitch:
            compared = others > 0 and not look.alone
            row = {"stitch": stitch, "people": int(count)}
            told.append({**row, "others": int(rest) if compared else None})
    # Each engine has its own order for the texts.
    if look.kind == "time":
        told.sort(key=lambda row: row["stitch"]["from"])
    else:
        told.sort(key=lambda row: (-row["people"], str(row["stitch"])))
    leads = [_lead(row, people, others) for row in told]
    best = max(leads, default=0)
    for row, lead in zip(told, leads, strict=True):
        row["stands_out"] = lead > 0 and lead == best
    return {
        "kind": look.kind,
        **({"property": look.property} if look.property else {}),
        "values": int(rows[0][3]) if rows else 0,
        "rows": told,
        "lead": best,
    }


def _lead(row: dict, people: int, others: int) -> float:
    """How much more often it is true of these people than of the others."""
    count, rest = row["people"], row["others"]
    if count < ENOUGH:
        return 0
    if row["stitch"] == {"stopped": True}:
        return share if (share := count / people) >= MANY else 0
    if rest is None:
        return 0
    lead = count / people - rest / others
    sure = strength(people, count, people + others, count + rest) > SURE
    return lead if lead >= FAR and sure else 0


def _open_one(looks: list[dict], stitches: Sequence[Stitch]) -> None:
    """The look that answers the question of the last stitch.

    After an event, what came next. Otherwise what sets these people apart, and when
    nothing does, what they did.
    """
    leads = [look.pop("lead") for look in looks]
    is_step = bool(stitches) and isinstance(stitches[-1], Did)
    first = 0 if is_step or not any(leads) else leads.index(max(leads))
    for number, look in enumerate(looks):
        look["first"] = number == first

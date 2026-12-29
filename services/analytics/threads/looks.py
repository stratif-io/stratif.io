"""What can be said of the people of a line. Each row is a stitch that can come next.

One query answers every look: the events are read once, whatever the number of looks.
"""

from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import best_unit, day_of, last_day
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql, parse_date
from services.analytics.threads.findings import Counted, best_of, can_compare
from services.analytics.threads.lines import (
    Line,
    is_another,
    lines,
    separates,
    went_on,
)
from services.analytics.threads.properties import main_properties
from services.analytics.threads.stitches import (
    Came,
    Did,
    Is,
    Often,
    Once,
    Returned,
    Stitch,
    Stopped,
)

MOST = 100  # rows of a look, the most common first
STOPPED = {"stopped": True}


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
    alone: str | None = None,
) -> dict:
    """The people at the end of a thread, and what can be said of them.

    With ``alone``, only what can be said of this property.
    """
    period = Period.of(start_date, end_date, stitches)
    unit = best_unit(period.days)
    asked = Asked(db, {}, start_date, end_date, filters, unit)
    line = lines(asked, stitches)
    if alone:
        looks = [_property(asked, alone)]
    else:
        looks = list(_looks(asked, line, stitches, period))
    at = separates(stitches)
    chosen = [] if at is None else stitches[at:]
    kinds = {one["name"]: one.get("category") for one in db.get_custom_properties()}
    fair = [_is_fair(look, chosen, kinds) for look in looks]
    if line.split:
        # A look that says nothing of the others does not read what they did.
        looks = [
            look if is_fair else replace(look, value=_of_the_kept(look.value))
            for look, is_fair in zip(looks, fair, strict=True)
        ]
    # The last look has everybody, once. It is not always shown, but always asked.
    looks.append(_returned(line))
    fair.append(_is_fair(looks[-1], chosen, kinds))
    query, values = asked.query(_sql(line, looks))
    found: list[list[tuple]] = [[] for _ in looks]
    for number, *row in db.execute(query, values):
        found[number].append(tuple(row))

    people = sum(int(count) for _, count, *_ in found[-1])
    others = sum(int(count) for *_, count, _ in found[-1]) if line.split else 0
    has_returned = any(isinstance(one, Returned | Often | Once) for one in stitches)
    if alone or period.days == 1 or has_returned:
        looks.pop()
    split = chosen[0] if chosen else None
    shown = [
        _shown(look, rows, people, others if is_fair else 0, split, kinds)
        for look, rows, is_fair in zip(looks, found, fair, strict=False)
        if not look.property or any(value is not None for value, *_ in rows)
    ]
    _open_one(shown, stitches)
    sql = interpolate_sql(query, values)
    return {
        "people": people,
        "others": others,
        "split": split and split.model_dump(by_alias=True, exclude_defaults=True),
        "looks": shown,
        "sql": sql,
    }


def _looks(
    asked: Asked,
    line: Line,
    stitches: Sequence[Stitch],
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
                lambda event: {"did": event} if event else STOPPED,
                alone=True,
            )
        else:
            # After a month, the events of the lines above can be done again.
            did = [one.did for one in stitches if isinstance(one, Did) and not one.no]
            yield Look(
                "events",
                f"CASE WHEN {is_another(asked, did)} THEN event_name END",
                lambda event: {"did": event} if event else None,
            )
    known = {one.property for one in stitches if isinstance(one, Is) and not one.no}
    for name in main_properties(asked.db):
        if name not in known:
            yield _property(asked, name)
    if period.days != 1:
        yield Look(
            "time",
            asked.db.as_text(asked.unit_of_event),
            lambda day: period.part(asked.unit, day_of(day)),
        )


def _property(asked: Asked, name: str) -> Look:
    return Look(
        "property",
        asked.text_of(name),
        lambda value: {"is": name, "value": value},
        name,
    )


def _returned(line: Line) -> Look:
    return Look(
        "returned",
        line.returned,
        lambda value: {"returned": True, **({} if value == "yes" else {"not": True})},
    )


def _is_fair(
    look: Look, chosen: Sequence[Stitch], kinds: Mapping[str, str | None]
) -> bool:
    """Whether the look can compare these people with the others."""
    return not look.alone and can_compare(chosen, kinds, look.kind, look.property)


def _of_the_kept(value: str) -> str:
    return f"CASE WHEN line_kept = 1 THEN {value} END"


def _sql(line: Line, looks: Sequence[Look]) -> str:
    """First, what each person said, once: most people do the same things again."""
    numbers = " UNION ALL ".join(f"SELECT {n} AS line_look" for n in range(len(looks)))
    said = ", ".join(f"{look.value} AS line_said_{n}" for n, look in enumerate(looks))
    values = " ".join(
        f"WHEN line_look = {n} THEN line_said_{n}" for n in range(len(looks))
    )
    return f"""
        WITH {", ".join(line.steps)},
        line_says AS (
            SELECT DISTINCT
                line_person,
                {"line_kept" if line.split else "1"} AS kept,
                {said}
            FROM {line.with_events}
            WHERE {line.within}
        ),
        line_seen AS (
            SELECT DISTINCT line_person, kept, line_look AS look, CASE {values} END AS value
            FROM line_says
            CROSS JOIN ({numbers}) AS looks
        ),
        line_known AS (
            SELECT
                kept,
                look,
                value,
                COUNT(value) OVER (PARTITION BY line_person, kept, look) AS said
            FROM line_seen
        ),
        line_counted AS (
            SELECT look, value, SUM(kept) AS people, SUM(1 - kept) AS others
            FROM line_known
            WHERE value IS NOT NULL OR said = 0
            GROUP BY look, value
        ),
        line_ranked AS (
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
            FROM line_counted
        )
        SELECT look, value, people, others, number
        FROM line_ranked
        WHERE place <= {MOST}
    """


def _shown(
    look: Look,
    rows: Sequence[tuple],
    people: int,
    others: int,
    split: Stitch | None,
    kinds: Mapping[str, str | None],
) -> dict:
    """The rows of a look, the one that stands out, and by how much it does.

    There are no ``others`` when nothing can be said of them.
    """
    told = [
        Counted(value, int(count), int(rest) if others else None, stitch == STOPPED)
        for value, count, rest, _ in rows
        if int(count) and (stitch := look.stitch(value))
    ]
    # Those who did nothing else are counted as a value, without a row.
    untold = any(int(count) and not look.stitch(value) for value, count, *_ in rows)
    # Each engine has its own order for the texts.
    if look.kind == "time":
        told.sort(key=lambda row: str(row.value))
    else:
        told.sort(key=lambda row: (row.ends, -row.people, str(row.value)))
    category = kinds.get(look.property or "")
    lead, best = best_of(told, people, others, split, look.kind, category)
    return {
        "kind": look.kind,
        **({"property": look.property} if look.property else {}),
        "values": int(rows[0][3]) - untold if rows else 0,
        "rows": [
            {
                "stitch": look.stitch(row.value),
                "people": row.people,
                "others": row.others,
                "stands_out": row is best,
            }
            for row in told
        ],
        "lead": round(lead, 3),
    }


def _open_one(looks: list[dict], stitches: Sequence[Stitch]) -> None:
    """The look that answers the question of the last stitch.

    After an event, what came next. Otherwise what sets these people apart, and when
    nothing does, what they did.
    """
    leads = [look["lead"] for look in looks]
    is_step = bool(stitches) and isinstance(stitches[-1], Did)
    first = 0 if is_step or not any(leads) else leads.index(max(leads))
    for number, look in enumerate(looks):
        look["first"] = number == first

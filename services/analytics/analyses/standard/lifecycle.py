"""Who is new, who stays, who is back and who is gone, unit after unit."""

from collections.abc import Callable
from datetime import date
from statistics import median

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import LONGEST, day_of, is_over, said_unit
from services.analytics.analyses.words import Unit, people

NOBODY = (0, 0, 0, 0)
# What somebody can be in a unit: how SQL knows it, and what is said of them.
ARE = {
    "Here again": ("here = 1 AND just_before = 1", "came {row} and the {unit} before"),
    "Back": (
        "here > just_before AND arrived = 0",
        "came back {row} after at least a {unit} away",
    ),
    "New": ("arrived = 1", "came for the first time {row}"),
    "Gone": ("here < just_before", "did not come {row} but did the {unit} before"),
}
NEW_IDENTITY = "Some tools, like Umami, give everybody a new identity each month."


def steps(asked: Asked) -> str:
    """For each person and each unit: were they here, and were they here just before?"""
    return f"""
        active AS (
            SELECT DISTINCT user_id, {asked.unit_of_event} AS unit
            FROM {asked.events}
            WHERE {asked.fits}
        ),
        marks AS (
            SELECT user_id, unit, 1 AS here, 0 AS was_here, 0 AS arrives FROM active
            UNION ALL
            SELECT user_id, {asked.unit_after("unit")}, 0, 1, 0 FROM active
            UNION ALL
            SELECT user_id, MIN(unit), 0, 0, 1 FROM active GROUP BY user_id
        ),
        each_person AS (
            SELECT
                user_id,
                unit,
                MAX(here) AS here,
                MAX(was_here) AS just_before,
                MAX(arrives) AS arrived
            FROM marks
            GROUP BY user_id, unit
        )
    """


def sql(asked: Asked) -> str:
    counts = ", ".join(
        f"SUM(CASE WHEN {condition} THEN 1 ELSE 0 END)" for condition, _ in ARE.values()
    )
    return f"""
        SELECT unit, {counts}
        FROM each_person
        WHERE {asked.unit_in_period("unit")}
        GROUP BY unit
        ORDER BY unit
    """


def who_are(condition: str) -> Callable[[Asked, str | None], str]:
    def sql(asked: Asked, unit: str | None) -> str:
        day = asked.value(str(date.fromisoformat(unit or "")))
        return f"SELECT user_id FROM each_person WHERE unit = {day} AND {condition}"

    return sql


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    known = {day_of(unit): tuple(map(int, counts)) for unit, *counts in rows}
    # People are gone from a unit where nobody came, but not after the last event.
    came = [unit for unit, counts in known.items() if any(counts[:3])]
    units = {unit: known.get(unit, NOBODY) for unit in asked.units(came)}
    whole = {day: units[day] for day in units if is_over(asked.unit, day)}
    return Answer(
        title=_title(asked.unit, list(whole.values())),
        detail=_detail(asked.unit, whole),
        columns=[
            Column(asked.unit.capitalize(), "day"),
            *map(Column, ARE),
        ],
        rows=[
            # Until it is over, those who are missing can still come.
            [str(unit), again, back, new, -gone if unit in whole else None]
            for unit, (again, back, new, gone) in units.items()
        ],
    )


def _title(unit: str, counts: list[tuple[int, ...]]) -> str:
    # Before the first person, nothing is typical.
    while counts and counts[0] == NOBODY:
        counts = counts[1:]
    if not counts:
        return f"The first {unit} is not over"
    gained = round(median(back + new for _, back, new, _ in counts))
    lost = round(median(gone for *_, gone in counts))
    return f"A typical {unit} gains {people(gained)} and loses {lost:,}"


def _detail(unit: str, whole: dict[date, tuple[int, ...]]) -> str:
    """What the last one was."""
    if not whole:
        return ""
    day, (again, back, new, gone) = list(whole.items())[-1]
    when = f"{'On' if unit == 'day' else 'In'} {said_unit(unit, day)}"
    were = {False: "were", True: "was"}
    said = (
        f"{when}, {people(new)} {were[new == 1]} new, {back:,} {were[back == 1]} back, "
        f"{again:,} {were[again == 1]} here again and {gone:,} {were[gone == 1]} gone."
    )
    # As many are gone as were there: in months, the tool can be the reason.
    is_lost = gone and not any(again or back for again, back, *_ in whole.values())
    return f"{said} {NEW_IDENTITY}" if is_lost and LONGEST[unit] > 7 else said


ANALYSIS = Analysis(
    section="Retention",
    name="Lifecycle",
    question="Each {unit}, how many people are new, stay, come back or leave",
    words={"unit": Unit()},
    steps=steps,
    sql=sql,
    answer=answer,
    people={
        name: People(words, who_are(condition))
        for name, (condition, words) in ARE.items()
    },
    figure="layers",
    icon="M21 12a9 9 0 1 1-6.2-8.6M21 3v6h-6",
)

"""Who is new, who stays, who is back and who is gone, unit after unit."""

from datetime import date
from statistics import median

from services.analytics.analyses.analysis import Analysis, Answer, Column
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import day_of, is_over, said_unit
from services.analytics.analyses.words import Unit, people

NOBODY = (0, 0, 0, 0)


def sql(asked: Asked) -> str:
    """For each person and each unit: were they here, and were they here just before?"""
    return f"""
        WITH active AS (
            SELECT DISTINCT user_id, {asked.unit_of_event} AS unit
            FROM events
            WHERE {asked.fits}
        ),
        arrivals AS (
            SELECT user_id, MIN(unit) AS arrival FROM active GROUP BY user_id
        ),
        marks AS (
            SELECT user_id, unit, 1 AS here, 0 AS just_before FROM active
            UNION ALL
            SELECT user_id, {asked.unit_after("unit")}, 0, 1 FROM active
        ),
        each_person AS (
            SELECT user_id, unit, MAX(here) AS here, MAX(just_before) AS just_before
            FROM marks
            GROUP BY user_id, unit
        )
        SELECT
            unit,
            SUM(here * just_before) AS here_again,
            SUM(CASE WHEN here > just_before AND unit > arrival THEN 1 ELSE 0 END) AS back,
            SUM(CASE WHEN unit = arrival THEN 1 ELSE 0 END) AS arrived,
            SUM(just_before - here * just_before) AS gone
        FROM each_person
        JOIN arrivals ON arrivals.user_id = each_person.user_id
        WHERE {asked.unit_in_period("unit")}
        GROUP BY unit
        ORDER BY unit
    """


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    known = {day_of(unit): tuple(map(int, counts)) for unit, *counts in rows}
    # People are gone from a unit where nobody came, but not after the last event.
    came = [unit for unit, counts in known.items() if any(counts[:3])]
    units = {unit: known.get(unit, NOBODY) for unit in asked.units(came)}
    whole = [unit for unit in units if is_over(asked.unit, unit)]
    return Answer(
        title=_title(asked.unit, [units[unit] for unit in whole]),
        detail=_detail(asked.unit, whole[-1], units[whole[-1]]) if whole else "",
        columns=[
            Column(asked.unit.capitalize(), "day"),
            *map(Column, ("Here again", "Back", "New", "Gone")),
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


def _detail(unit: str, day: date, counts: tuple[int, ...]) -> str:
    again, back, new, gone = counts
    when = f"{'On' if unit == 'day' else 'In'} {said_unit(unit, day)}"
    were = {False: "were", True: "was"}
    return (
        f"{when}, {people(new)} {were[new == 1]} new, {back:,} {were[back == 1]} back, "
        f"{again:,} {were[again == 1]} here again and {gone:,} {were[gone == 1]} gone."
    )


ANALYSIS = Analysis(
    section="Retention",
    name="Lifecycle",
    question="Each {unit}, how many people are new, stay, come back or leave",
    words={"unit": Unit()},
    sql=sql,
    answer=answer,
    figure="layers",
    icon="M21 12a9 9 0 1 1-6.2-8.6M21 3v6h-6",
)

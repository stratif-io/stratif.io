"""How regularly people come: on how many days, or in how many weeks."""

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.units import LONGEST
from services.analytics.analyses.words import (
    NEW_IDENTITY,
    Event,
    Unit,
    counted,
    did,
    people,
    percent,
)

MOST = 31  # columns: those who came more often are in the last one


def steps(asked: Asked) -> str:
    return f"""
        each_person AS (
            SELECT user_id, COUNT(DISTINCT {asked.unit_of_event}) AS times
            FROM {asked.events}
            WHERE {asked.in_period} AND {asked.fits} AND {asked.did("event")}
            GROUP BY user_id
        )
    """


def sql(asked: Asked) -> str:
    return """
        SELECT times, COUNT(*) AS people
        FROM each_person
        GROUP BY times
        ORDER BY times
    """


def regulars(asked: Asked, row: str | None) -> str:
    """Those of "3", or of "31 or more"."""
    times, _, more = (row or "").partition(" ")
    condition = f"times {'>=' if more else '='} {asked.value(int(times))}"
    return f"SELECT user_id FROM each_person WHERE {condition}"


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    people_by_times = {int(times): int(count) for times, count in rows}
    most = max(people_by_times, default=0)
    counts = [people_by_times.get(times, 0) for times in range(1, most + 1)]
    if most > MOST:
        counts[MOST - 1 :] = [sum(counts[MOST - 1 :])]
    everybody = sum(counts)

    event = asked.words["event"]
    came = did(event) if event else "came"
    unit = asked.unit
    on = "on" if unit == "day" else "in"
    if most > 1:
        once = percent(counts[0], everybody)
        title = f"{once} of the people {came} {on} one {unit} only"
        regular = asked.db.get_power_user_threshold_days()
        count = sum(n for times, n in people_by_times.items() if times >= regular)
        who = f"{people(count)} of {everybody:,}" if count else "Nobody"
        detail = f"{who} {came} {on} {counted(regular, unit)} or more."
    else:
        title = f"Nobody {came} {on} more than one {unit}"
        detail = NEW_IDENTITY if LONGEST[unit] > 7 else ""
    return Answer(
        title=title,
        detail=detail,
        columns=[Column(f"{unit.capitalize()}s", "text"), Column("People")],
        rows=[
            [f"{times} or more" if times == MOST < most else str(times), count]
            for times, count in enumerate(counts, 1)
        ],
    )


ANALYSIS = Analysis(
    section="Retention",
    name="Habits",
    question="During how many {unit}s did people do {event}",
    words={"unit": Unit(), "event": Event(any="anything")},
    steps=steps,
    sql=sql,
    answer=answer,
    people={"People": People("did {event} during {row} different {unit}s", regulars)},
    figure="columns",
    icon="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6"
    "a2 2 0 0 1 2-2zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01",
)

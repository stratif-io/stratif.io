"""How long people take from one event to another."""

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.words import (
    Event,
    did,
    duration,
    named,
    people,
    percent,
)

# Seconds, and what is under them.
STEPS = [
    (60, "under 1 minute"),
    (3_600 // 6, "1 to 10 minutes"),
    (3_600, "10 to 60 minutes"),
    (86_400, "1 to 24 hours"),
    (7 * 86_400, "1 to 7 days"),
    (30 * 86_400, "7 to 30 days"),
]
NAMES = [*(name for _, name in STEPS), "over 30 days"]
NEVER = -1


def steps(asked: Asked) -> str:
    """From the first time somebody does one, to the first time they then do the other."""
    after = ">" if asked.words["start"] == asked.words["end"] else ">="
    cases = " ".join(
        f"WHEN seconds < {seconds} THEN {step}"
        for step, (seconds, _) in enumerate(STEPS)
    )
    step = f"CASE WHEN seconds IS NULL THEN {NEVER} {cases} ELSE {len(STEPS)} END"
    return f"""
        started AS (
            SELECT
                user_id, timestamp, event_name,
                MIN(CASE WHEN {asked.did("start")} THEN timestamp END)
                    OVER (PARTITION BY user_id) AS start_at
            FROM {asked.events}
            WHERE {asked.in_period} AND {asked.fits}
        ),
        ended AS (
            SELECT
                user_id, start_at,
                MIN(
                    CASE WHEN {asked.did("end")} AND timestamp {after} start_at
                    THEN timestamp END
                ) AS end_at
            FROM started
            WHERE start_at IS NOT NULL
            GROUP BY user_id, start_at
        ),
        timed AS (
            SELECT user_id, {asked.db.seconds_between("start_at", "end_at")} AS seconds
            FROM ended
        ),
        ranked AS (
            SELECT
                user_id,
                seconds,
                {step} AS step,
                ROW_NUMBER() OVER (
                    PARTITION BY CASE WHEN seconds IS NULL THEN 0 ELSE 1 END
                    ORDER BY seconds
                ) AS turn,
                COUNT(*) OVER (
                    PARTITION BY CASE WHEN seconds IS NULL THEN 0 ELSE 1 END
                ) AS total
            FROM timed
        )
    """


def sql(asked: Asked) -> str:
    return """
        SELECT
            step,
            COUNT(*) AS people,
            MIN(CASE WHEN 2 * turn >= total THEN seconds END) AS half
        FROM ranked
        GROUP BY step
        ORDER BY step
    """


def as_fast(asked: Asked, row: str | None) -> str:
    return f"SELECT user_id FROM ranked WHERE step = {NAMES.index(row or '')}"


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    start, end = asked.words["start"], asked.words["end"]
    counts = {int(step): int(count) for step, count, _ in rows}
    began = sum(counts.values())
    done = began - counts.pop(NEVER, 0)
    halves = [float(half) for *_, half in rows if half is not None]
    return Answer(
        title=f"Half of them take {duration(min(halves))} or less"
        if halves
        else f"Nobody {did(end)} after {named(start)}",
        detail=f"{people(done)} of the {began:,} who {did(start)} then {did(end)}: "
        f"{percent(done, began)}.",
        columns=[Column("Time", "text"), Column("People")],
        rows=[[name, counts.get(step, 0)] for step, name in enumerate(NAMES)]
        if done
        else [],
    )


ANALYSIS = Analysis(
    section="Conversion",
    name="Delays",
    question="How long after {start} do people do {end}",
    words={"start": Event(step="first"), "end": Event(step="last")},
    steps=steps,
    sql=sql,
    answer=answer,
    people={"People": People("did {end} {row} after {start}", as_fast)},
    figure="columns",
    icon="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
)

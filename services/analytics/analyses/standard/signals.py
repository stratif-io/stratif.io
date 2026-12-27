"""What goes with an event that matters: what people do before it, more than the others."""

from services.analytics.analyses.analysis import Analysis, Answer, Column, People
from services.analytics.analyses.asked import Asked
from services.analytics.analyses.chance import CHANCE, strength
from services.analytics.analyses.words import (
    Event,
    did,
    do,
    named,
    people,
    percent,
    verb,
)

MOST = 20
ENOUGH = 10, 0.2  # people, or a share of them all where there are few
WARNING = "One goes with the other: it may not be the reason."
COLUMNS = [
    Column("Event", "text"),
    Column("Without it", "percent"),
    Column("With it", "percent"),
    Column("People"),
]


def steps(asked: Asked) -> str:
    return f"""
        marked AS (
            SELECT
                user_id, timestamp, event_name,
                MIN(CASE WHEN {asked.did("event")} THEN timestamp END)
                    OVER (PARTITION BY user_id) AS goal_at
            FROM {asked.events}
            WHERE {asked.in_period} AND {asked.fits}
        )
    """


def before(asked: Asked) -> str:
    """What people do after the goal says nothing about it, and is left out."""
    is_goal = asked.did("event")
    return f"NOT ({is_goal}) AND (goal_at IS NULL OR timestamp <= goal_at)"


def sql(asked: Asked) -> str:
    return f"""
        SELECT
            event_name,
            COUNT(DISTINCT user_id) AS did,
            COUNT(DISTINCT CASE WHEN goal_at IS NOT NULL THEN user_id END) AS reached,
            (SELECT COUNT(DISTINCT user_id) FROM marked) AS everybody,
            (
                SELECT COUNT(DISTINCT CASE WHEN goal_at IS NOT NULL THEN user_id END)
                FROM marked
            ) AS all_reached
        FROM marked
        WHERE {before(asked)}
        GROUP BY event_name
        ORDER BY did DESC, event_name
    """


def who_did(asked: Asked, event: str | None) -> str:
    condition = f"{before(asked)} AND event_name = {asked.value(event)}"
    return f"SELECT user_id FROM marked WHERE {condition}"


def answer(asked: Asked, rows: list[tuple]) -> Answer:
    goal = asked.words["event"]
    signals = []
    everybody, all_reached = map(int, rows[0][3:])
    enough = min(ENOUGH[0], ENOUGH[1] * everybody)
    if 0 < all_reached < enough:
        return Answer(
            title=f"Only {people(all_reached)} {did(goal)}",
            detail="This is too few to say what goes with it.",
            columns=COLUMNS,
            rows=[],
        )
    for event, *numbers in rows:
        done, reached, *_ = map(int, numbers)
        others, others_reached = everybody - done, all_reached - reached
        weight = strength(done, reached, everybody, all_reached)
        # What one person does is chance too.
        if weight > CHANCE and done >= enough:
            row = [event, others_reached / others, reached / done, done]
            signals.append((weight, row))
    signals.sort(key=lambda signal: -signal[0])
    best = [row for _, row in signals[:MOST]]
    return Answer(
        title=_title(goal, best),
        detail=_detail(goal, best),
        columns=COLUMNS,
        rows=best,
    )


def _title(goal: str | None, signals: list[list]) -> str:
    if not signals:
        return f"Nothing tells those who {do(goal)} from the others"
    event, _, share, _ = signals[0]
    return f"{percent(share, 1)} of those who {do(event)} then {do(goal)}"


def _detail(goal: str | None, signals: list[list]) -> str:
    if not signals:
        return f"No other event comes before {named(goal)} more often than without it."
    event, others, *_ = signals[0]
    if not others:
        return f"Nobody {verb(goal, 'does')} it without {named(event)}. {WARNING}"
    return f"Only {percent(others, 1)} of the others {verb(goal, 'do')} it. {WARNING}"


ANALYSIS = Analysis(
    section="Conversion",
    name="Signals",
    question="What do people do before {event}, more than the others,",
    words={"event": Event()},
    steps=steps,
    sql=sql,
    answer=answer,
    people={"People": People("did {row} before any {event}", who_did)},
    figure="ranks",
    icon="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16",
)

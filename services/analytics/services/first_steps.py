"""The steps of a funnel to start with: a way that many people really take."""

import re

from services.analytics.services.analytics_db import AnalyticsDatabase

STEPS = 4
EVENTS = 25  # the most common ones: the others make no way
PEOPLE = 20_000  # enough to know what comes before what
SHARE = 0.05  # of the people of a step, who come from the one before
ALWAYS = 0.95  # of them: an invoice follows its order, and this step says nothing
ONCE = 2  # times for each person: more often than that, it marks no progress
# To undo something, or to fail, is nowhere to lead people.
UNDONE = re.compile(
    r"cancel|refund|unsubscri|delet|remov|churn|fail|error|expir|reject|refus|declin"
    r"|abandon|uninstall|(log|sign)(ged|ed)?[ _-]?out|annul|r[ée]sili|rembours|supprim"
    r"|d[ée](sabonn|sinstall|connex|connect)|[ée]ch(ou|ec)|erreur",
    re.IGNORECASE,
)


def first_steps(db: AnalyticsDatabase, start_date: str | None = None) -> list[str]:
    conditions, params = db.between(start_date, None)
    in_period = " AND ".join(conditions) or "1 = 1"
    return way_through(
        db.execute(
            f"""
            WITH some_people AS (
                SELECT DISTINCT user_id FROM events WHERE {in_period}
                ORDER BY user_id LIMIT {PEOPLE}
            ),
            firsts AS (
                SELECT user_id, event_name, MIN(timestamp) AS moment, COUNT(*) AS times
                FROM events
                WHERE {in_period} AND user_id IN (SELECT user_id FROM some_people)
                GROUP BY user_id, event_name
            ),
            common AS (
                SELECT event_name FROM firsts
                GROUP BY event_name ORDER BY COUNT(*) DESC, event_name LIMIT {EVENTS}
            )
            SELECT
                a.event_name AS step, b.event_name AS later,
                COUNT(*) AS people, SUM(a.times) AS times_done
            FROM firsts AS a
            JOIN firsts AS b ON a.user_id = b.user_id
            WHERE a.event_name IN (SELECT event_name FROM common)
                AND b.event_name IN (SELECT event_name FROM common)
                AND (a.moment < b.moment OR a.event_name = b.event_name)
            GROUP BY a.event_name, b.event_name
            """,
            params + params,
        )
    )


def way_through(rows: list[tuple]) -> list[str]:
    """The way in these rows: an event, a later one, how many people did both.

    An event with itself says how many people did it, and how many times.
    """
    people = {(first, then): int(count) for first, then, count, _ in rows}
    each = {
        first: float(times) / count
        for first, then, count, times in rows
        if first == then
    }

    def comes_first(a: str, b: str) -> bool:
        return people.get((a, b), 0) > people.get((b, a), 0)

    def leads_to(a: str, b: str) -> bool:
        enough = SHARE * max(people[a, a], people[b, b])
        return comes_first(a, b) and people[a, b] >= enough

    def is_an_echo(event: str) -> bool:
        """Everybody who did another one did it next, and nobody else."""
        return any(
            comes_first(one, event)
            and people[one, event]
            >= ALWAYS * max(people[one, one], people[event, event])
            for one in each
        )

    def way(events: list[str]) -> list[str]:
        once = [event for event in events if each[event] < ONCE] or events
        steps = [max(once, key=lambda event: people[event, event])] if once else []
        for event in events:
            if event in steps:
                continue
            place = sum(comes_first(step, event) for step in steps)
            longer = [*steps[:place], event, *steps[place:]]
            if all(leads_to(a, b) for a, b in zip(longer, longer[1:], strict=False)):
                steps = longer
            if len(steps) == STEPS:
                break
        return steps if len(steps) > 1 else []

    rarest = sorted(each, key=lambda event: (each[event], -people[event, event], event))
    goals = [event for event in rarest if not UNDONE.search(event)]
    # Again and again: an order is rare among visitors, not among those with a cart.
    telling = way([event for event in goals if not is_an_echo(event)] * STEPS)
    if len(telling) > 2:
        return telling
    return way(sorted(goals * STEPS, key=is_an_echo)) or way(rarest * STEPS)

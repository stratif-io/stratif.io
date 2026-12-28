"""What people do next: the steps that can break."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from services.analytics.analyses.asked import Asked
from services.analytics.breaks.tries import tries
from services.analytics.breaks.weeks import DAY, WEEK, Weeks
from services.analytics.services.first_steps import UNDONE

# Weeks that are read, far from each other: one comes before a break, and another has what
# people only do since last month. A small application needs more of them, until this
# many people came: a few carts a week say little of what leads to an order.
READ, PEOPLE = 4, 10_000
# The most common ones. An order can be the rarest thing that people do.
EVENTS = 100

# Somebody starts on this many days at least, and on this share of them the end follows.
OFTEN, FOLLOWS = 30, 0.1
# The end comes after its start on this share of the days when somebody does it.
AFTER = 0.5
# People open an application every day and sign up once: fewer and fewer of these days have
# a signup, and nothing is wrong. When they start again on this many days, the end follows
# this much of what it did on their first one.
AGAIN, AS_OFTEN = 10, 0.5


@dataclass(frozen=True)
class Step:
    """``checkout_started``, then ``order_placed`` on the same day."""

    start: str
    end: str

    @property
    def said(self) -> dict[str, str]:
        """What it is, for whoever says it."""
        return {"kind": "step", "start": self.start, "end": self.end}

    def tries(self, asked: Asked, weeks: Weeks, more: Mapping[str, str]) -> str:
        """The first steps of a query, that ``tries`` explains."""
        # What starts on the last day can end on the next one.
        read = asked.between(str(weeks.first), str(weeks.last + DAY))
        return tries(asked, self.start, self.end, more, f"{read} AND {asked.fits}")


def steps_of(asked: Asked, weeks: Weeks, people: Sequence[int]) -> list[Step]:
    """For each thing that people do, what leads to it the most surely.

    ``people`` says how many came each week. A test event, or a wrong date, can be months
    older than the application: a week without anybody would teach nothing.
    """
    read = " OR ".join(
        f"({asked.between(str(first), str(first + WEEK - DAY))})"
        for first in map(weeks.start, that_are_read(people))
    )
    query, values = asked.query(f"""
        WITH step_did AS (
            SELECT
                user_id AS step_person,
                DATE(timestamp) AS step_day,
                event_name AS step_event,
                MIN(timestamp) AS step_first,
                MAX(timestamp) AS step_last
            FROM events
            WHERE ({read}) AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id, DATE(timestamp), event_name
        ),
        step_common AS (
            SELECT step_event AS common_event
            FROM step_did
            GROUP BY step_event
            ORDER BY COUNT(*) DESC, step_event
            LIMIT {EVENTS}
        ),
        step_turns AS (
            SELECT
                step_person, step_day, step_event, step_first, step_last,
                ROW_NUMBER() OVER (
                    PARTITION BY step_person, step_event ORDER BY step_day
                ) AS step_turn
            FROM step_did
            WHERE step_event IN (SELECT common_event FROM step_common)
        )
        SELECT
            a.step_event AS step_start,
            b.step_event AS step_end,
            COUNT(*) AS step_days,
            SUM(CASE WHEN a.step_turn = 1 THEN 1 ELSE 0 END) AS step_firsts
        FROM step_turns AS a
        JOIN step_turns AS b
            ON a.step_person = b.step_person AND a.step_day = b.step_day
        WHERE a.step_first <= b.step_last
        GROUP BY a.step_event, b.step_event
    """)
    rows = asked.db.execute(query, values)
    return that_lead(
        {(start, end): (int(days), int(firsts)) for start, end, days, firsts in rows}
    )


def that_are_read(people: Sequence[int]) -> list[int]:
    """The weeks that say what people do next, among those when somebody came."""
    known = [week for week, many in enumerate(people) if many]
    needed = max(READ, round(PEOPLE * len(known) / sum(people)))
    read = min(needed, len(known))
    return [known[len(known) * one // read] for one in range(read)]


def that_lead(ways: Mapping[tuple[str, str], tuple[int, int]]) -> list[Step]:
    """The best start of each thing that people do, if there is one.

    ``ways`` has, for two events, on how many days somebody did both in this order, and
    for how many of them it was the first day of the start. An event with itself has all
    its days.
    """
    days = {way: number for way, (number, _) in ways.items()}
    events = sorted({start for start, _ in ways})

    def leads(start: str, end: str) -> bool:
        both = days.get((start, end), 0)
        return (
            start != end
            and days[start, start] >= OFTEN
            and both > days.get((end, start), 0)
            and both >= FOLLOWS * days[start, start]
            and both >= AFTER * days[end, end]
            and is_done_again(start, end)
        )

    def is_done_again(start: str, end: str) -> bool:
        both, first_both = ways[start, end]
        starts, first_starts = ways[start, start]
        again = starts - first_starts
        usual = first_both / first_starts
        return again < AGAIN or both - first_both >= AS_OFTEN * usual * again

    found = []
    for end in events:
        starts = [start for start in events if leads(start, end)]
        if starts and not UNDONE.search(end):
            best = max(starts, key=lambda one: days[one, end] / days[one, one])
            found.append(Step(best, end))
    return found

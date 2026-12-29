"""How many people go from each step to the next one: everybody, and each group."""

from collections.abc import Collection, Iterable, Mapping, Sequence
from itertools import batched, pairwise
from typing import Any, NamedTuple

from services.analytics.analyses.asked import Asked
from services.analytics.analyses.chance import Compared, differences, is_enough
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.services.validators import interpolate_sql

MOST = 50  # groups in the answer


class Going(NamedTuple):
    """How far some people go."""

    # How many did each step.
    users: Sequence[int]
    # At the place of a step that people can skip, how many did it then the next one.
    went_on: Sequence[int | None] = ()

    @property
    def aside(self) -> list[int]:
        """The places of the steps that people can skip."""
        return [at for at, on in enumerate(self.went_on) if on is not None]

    def between(self, start: int, end: int) -> tuple[int, int]:
        """How many people are at a step, and how many of them get to another one."""
        on = self.went_on[start] if self.went_on else None
        return self.users[start], self.users[end] if on is None else on

    def said(self) -> dict:
        on = {"went_on": self.went_on} if self.went_on else {}
        return {"users": self.users, **on}


class Group(NamedTuple):
    """Those whose first step has the same source, the same country..."""

    value: str | None
    going: Going


def funnel(
    db: AnalyticsDatabase,
    steps: Sequence[str],
    start_date: str | None,
    end_date: str | None,
    filters: Mapping[str, str | None],
    *,
    skipped: Collection[int] = (),
    device_type: str | None = None,
    by: str | None = None,
) -> dict:
    """``skipped``: the numbers of the steps that people can skip. The first step is 1."""
    asked = Asked(db, {}, start_date, end_date, filters)
    scope = f"{asked.in_period} AND {asked.fits}"
    if device_type:
        scope += f" AND device_type = {asked.value(device_type)}"

    def going(numbers: Iterable[int | None]) -> Going:
        count = iter([int(number or 0) for number in numbers])
        users = [next(count) for _ in steps]
        on = [next(count) if n in skipped else None for n in range(1, len(steps) + 1)]
        return Going(users, on if skipped else ())

    people = asked.query(_people(asked, steps, skipped, scope, by))
    rows = db.execute(*people)
    if by:
        shown, others, all_of_them = _groups(rows, len(steps) + len(skipped))
        groups = [Group(value, going(numbers)) for value, numbers in shown]
        everybody = going(all_of_them)
        split = {
            "groups": [{"value": value, **one.said()} for value, one in groups],
            "others": others and {"groups": others[0], **going(others[1]).said()},
            "compared": sum(
                is_enough(one.users[0], everybody.users[0]) for _, one in groups
            ),
            "apart": apart(groups, everybody),
        }
    else:
        everybody, split = going(rows[0]), {}

    did = asked.query(_times(asked, steps, scope))
    times = [int(number or 0) for number in db.execute(*did)[0]]
    return {
        "sql": [interpolate_sql(*people), interpolate_sql(*did)],
        "events": list(steps),
        "total_steps": len(steps),
        "data": rates(steps, everybody, times),
        **split,
    }


def apart(groups: Sequence[Group], everybody: Going) -> list[dict]:
    """Where each group is the most unlike the others, the most certain first.

    From one step to the next, or all the way. Two groups are as far from each other: the
    one that stops comes first, or the one that goes aside.
    """
    aside = everybody.aside
    line = [at for at in range(len(everybody.users)) if at not in aside]
    through = [(at - 1, at) for at in aside] + [(at, at + 1) for at in aside]
    ways = [*{*pairwise(line), *through, (0, line[-1])}]
    far = differences(
        [
            Compared(*going.between(*way), *everybody.between(*way))
            for _, going in groups
            for way in ways
        ]
    )
    found = []
    for (value, going), its in zip(groups, batched(far, len(ways)), strict=True):
        certain, (start, end) = max(zip(its, ways, strict=True))
        if certain:
            people, done = going.between(start, end)
            on_line = people - done if end in aside else done
            told = {"group": value, "from_step": start + 1, "to_step": end + 1}
            found.append((-certain, on_line / people, told))
    return [told for *_, told in sorted(found, key=lambda one: one[:2])]


def _times(asked: Asked, steps: Sequence[str], scope: str) -> str:
    """How many times each step was done, whoever did it."""
    is_one = [f"event_name = {asked.value(step)}" for step in steps]
    times = [f"SUM(CASE WHEN {one} THEN 1 ELSE 0 END)" for one in is_one]
    return f"""
        SELECT {", ".join(times)}
        FROM events
        WHERE ({" OR ".join(is_one)}) AND {scope}
    """


def _people(
    asked: Asked,
    steps: Sequence[str],
    skipped: Collection[int],
    scope: str,
    by: str | None,
) -> str:
    """How many people did each step. Each one comes after the one before."""
    place = "place, " if by else ""
    ctes = [f"funnel_1 AS ({_first(asked, steps[0], scope, by)})"]
    reached = [f"SELECT {place}1 AS step FROM funnel_1"]
    # What each count adds up. Those who did a step that people can skip, then the next
    # one, are once in what is reached: they have a number of their own.
    counts = {"1": [1]}
    for number in range(2, len(steps) + 1):
        if number in skipped:
            continue
        aside = number - 1 if number - 1 in skipped else None
        ctes.append(
            f"funnel_{number} AS ({_next(asked, steps, skipped, number, scope, by)})"
        )
        if aside is None:
            reached.append(f"SELECT {place}{number} AS step FROM funnel_{number}")
            counts[f"{number}"] = [number]
            continue
        both = len(steps) + aside
        reached.append(f"""
            SELECT
                {place}
                CASE
                    WHEN aside <= since THEN {both}
                    WHEN since IS NULL THEN {aside}
                    ELSE {number}
                END AS step
            FROM funnel_{number}
        """)
        counts |= {f"{aside}": [aside, both], f"{number}": [number, both]}
    counts |= {f"{one}_went_on": [len(steps) + one] for one in sorted(skipped)}
    ctes.append(f"reached AS ({' UNION ALL '.join(reached)})")
    sums = {
        name: f"SUM(CASE WHEN step IN ({', '.join(map(str, some))}) THEN 1 ELSE 0 END)"
        for name, some in counts.items()
    }
    if not by:
        return f"WITH {', '.join(ctes)} SELECT {', '.join(sums.values())} FROM reached"
    return f"""
        WITH {", ".join(ctes)}
        SELECT
            place,
            {", ".join(f"{some} AS step_{name}" for name, some in sums.items())},
            COUNT(*) OVER () AS places,
            {", ".join(f"SUM({some}) OVER () AS all_{name}" for name, some in sums.items())}
        FROM reached
        GROUP BY place
        ORDER BY step_1 DESC, CASE WHEN place IS NULL THEN 1 ELSE 0 END, place
        LIMIT {MOST}
    """


def _first(asked: Asked, step: str, scope: str, by: str | None) -> str:
    """When each person starts, and what this first step says of them."""
    did = f"event_name = {asked.value(step)} AND user_id IS NOT NULL AND {scope}"
    if not by:
        return f"""
            SELECT user_id, MIN(timestamp) AS since
            FROM events
            WHERE {did}
            GROUP BY user_id
        """
    value = asked.text_of(by)
    # Of several ones at the same moment, one that says it, and always the same.
    return f"""
        SELECT user_id, place, timestamp AS since
        FROM (
            SELECT
                user_id,
                timestamp,
                {value} AS place,
                ROW_NUMBER() OVER (
                    PARTITION BY user_id
                    ORDER BY
                        timestamp,
                        CASE WHEN {value} IS NULL THEN 1 ELSE 0 END,
                        {value}
                ) AS turn
            FROM events
            WHERE {did}
        ) AS starts
        WHERE turn = 1
    """


def _next(
    asked: Asked,
    steps: Sequence[str],
    skipped: Collection[int],
    number: int,
    scope: str,
    by: str | None,
) -> str:
    """When each person does this step, and the one that they can skip before it.

    ``since`` is NULL for those who stop at the step that they could skip.
    """
    kept = "prev.user_id, prev.place" if by else "prev.user_id"
    aside = number - 1 if number - 1 in skipped else None

    def comes(number: int) -> str:
        # The same moment counts, but once is not twice.
        done = [steps[at - 1] for at in range(1, number) if at not in skipped]
        after = ">" if steps[number - 1] in done else ">="
        return f"e.timestamp {after} prev.since"

    def named(number: int) -> str:
        return f"event_name = {asked.value(steps[number - 1])}"

    if aside is None:
        return f"""
            SELECT {kept}, MIN(e.timestamp) AS since
            FROM funnel_{number - 1} prev
            JOIN (
                SELECT user_id, timestamp
                FROM events
                WHERE {named(number)} AND {scope}
            ) e ON prev.user_id = e.user_id
            WHERE {comes(number)}
            GROUP BY {kept}
        """
    return f"""
        SELECT
            {kept},
            MIN(CASE WHEN e.{named(aside)} THEN e.timestamp END) AS aside,
            MIN(CASE WHEN e.{named(number)} THEN e.timestamp END) AS since
        FROM funnel_{aside - 1} prev
        JOIN (
            SELECT user_id, timestamp, event_name
            FROM events
            WHERE ({named(aside)} OR {named(number)}) AND {scope}
        ) e ON prev.user_id = e.user_id
        WHERE
            (e.{named(aside)} AND {comes(aside)})
            OR (e.{named(number)} AND {comes(number)})
        GROUP BY {kept}
    """


def _groups(rows: Sequence[tuple], width: int) -> tuple[list, tuple | None, list[int]]:
    """The counts of each group, of those that have no row together, and of everybody."""
    if not rows:
        return [], None, [0] * width
    groups = [(value, [*map(int, counts[:width])]) for value, *counts in rows]
    # Each engine has its own order for the texts.
    groups.sort(key=lambda one: (-one[1][0], one[0] is None, one[0]))
    places, *everybody = map(int, rows[0][1 + width :])
    if places == len(groups):
        return groups, None, everybody
    shown = [sum(counts) for counts in zip(*(some for _, some in groups), strict=True)]
    left = [all - some for all, some in zip(everybody, shown, strict=True)]
    return groups, (places - len(groups), left), everybody


def rates(steps: Sequence[str], everybody: Going, times: Sequence[int]) -> list[dict]:
    """Each step for everybody, with its share of the one before and of the first."""

    def share(part: int, whole: int) -> float:
        return round(part / whole * 100, 2) if whole else 0.0

    users, went_on = everybody
    data = []
    before = users[0]
    for at, (step, people, done) in enumerate(zip(steps, users, times, strict=True)):
        row: dict[str, Any] = {
            "step": at + 1,
            "event": step,
            "occurrences": done,
            "users": people,
            "step_conversion_rate": share(people, before),
            "overall_conversion_rate": share(people, users[0]),
            "dropoff_rate": round(100 - share(people, before), 2) if before else 0.0,
            "dropoff_users": before - people,
        }
        if at in everybody.aside:
            # Nobody stops for going without it.
            row |= {"dropoff_rate": 0, "dropoff_users": 0}
            row |= {"optional": True, "went_on": went_on[at]}
        else:
            before = people
        data.append(row)
    return data

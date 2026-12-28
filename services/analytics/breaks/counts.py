"""How many people come and how often they do each thing, by week and by group."""

from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass

from services.analytics.analyses.asked import ALWAYS, Asked
from services.analytics.breaks.weeks import Weeks

# Values of a property that are read, the most common first. A client who leaves is one
# among hundreds. Few of them do a thing often enough to say that it is broken for them.
CLIENTS, MOST = 200, 50

# A property and one of its values. None is everybody.
Group = tuple[str, str] | None


@dataclass(frozen=True)
class Counts:
    """How many times each group did each thing, week after week."""

    weeks: int
    times: Mapping[Group, Mapping[str, Sequence[int]]]

    def of(self, group: Group, event: str) -> Sequence[int]:
        return self.times.get(group, {}).get(event) or [0] * self.weeks

    def others(self, group: Group, event: str) -> list[int]:
        """Everybody but this group."""
        pairs = zip(self.of(None, event), self.of(group, event), strict=True)
        return [all_of_them - those for all_of_them, those in pairs]


def count_people(
    asked: Asked, weeks: Weeks, properties: Sequence[str]
) -> dict[Group, list[int]]:
    """How many people of each group came, week after week."""
    people: dict[Group, list[int]] = {None: [0] * weeks.count}
    rows = _rows(
        asked,
        weeks,
        properties,
        "user_id",
        "user_id AS count_person, '' AS count_event",
    )
    for group, week, _, number in _each_week(
        asked, weeks, properties, rows, "COUNT(DISTINCT count_person)", most=CLIENTS
    ):
        people.setdefault(group, [0] * weeks.count)[week] = number
    return people


def count_times(
    asked: Asked, weeks: Weeks, properties: Sequence[str], events: Sequence[str]
) -> Counts:
    is_one = f"event_name IN ({', '.join(map(asked.value, events))})"
    rows = _rows(
        asked, weeks, properties, "event_name", "event_name AS count_event", is_one
    )
    return times_of(asked, weeks, properties, rows)


def times_of(
    asked: Asked, weeks: Weeks, properties: Sequence[str], rows: str
) -> Counts:
    """``rows`` is explained in ``_each_week``."""
    times: dict[Group, dict[str, list[int]]] = {}
    for group, week, event, number in _each_week(
        asked, weeks, properties, rows, "SUM(count_times)", most=MOST
    ):
        each = times.setdefault(group, {})
        each.setdefault(event, [0] * weeks.count)[week] = number
    return Counts(weeks.count, times)


def _rows(
    asked: Asked,
    weeks: Weeks,
    properties: Sequence[str],
    by: str,
    row: str,
    where: str = ALWAYS,
) -> str:
    """The events of these weeks, put together ``by`` person or by event."""
    texts = [asked.text_of(name) for name in properties]
    named = "".join(f", {text} AS value_{at}" for at, text in enumerate(texts))
    week = weeks.sql(asked, "DATE(timestamp)")
    return f"""
        count_rows AS (
            SELECT {row}, {week} AS count_week, COUNT(*) AS count_times{named}
            FROM events
            WHERE {asked.between(str(weeks.first), str(weeks.last))}
                AND {asked.fits} AND user_id IS NOT NULL AND {where}
            GROUP BY {", ".join([by, week, *texts])}
        )
    """


def _each_week(
    asked: Asked,
    weeks: Weeks,
    properties: Sequence[str],
    rows: str,
    number: str,
    *,
    most: int,
) -> Iterator[tuple[Group, int, str, int]]:
    """A group, a week, an event, and their number.

    ``rows`` is the beginning of the query, until its step ``count_rows``: a
    ``count_event`` and its ``count_week``, with the values of the properties.

    One query reads the events once, whatever the number of groups. Each row goes to its
    groups, one for each property. Everybody comes last, apart: PostgreSQL keeps the rows
    that are read twice. Read once, it would compute them again for each property.
    """
    kinds = " UNION ALL ".join(
        f"SELECT {at} AS kind" for at in range(len(properties) + 1)
    )
    cases = [f"WHEN kind = {at} THEN value_{at}" for at in range(len(properties))]
    # The last kind has no value, for events without any property.
    value = f"CASE {' '.join(cases)} WHEN 1 = 0 THEN '' END"
    query, values = asked.query(f"""
        WITH {rows},
        count_each AS (
            SELECT
                kind, {value} AS count_value, count_week, count_event,
                {number} AS count_number
            FROM count_rows CROSS JOIN ({kinds}) AS kinds
            GROUP BY kind, {value}, count_week, count_event
        ),
        count_all AS (
            SELECT
                kind, count_value, count_week, count_event, count_number,
                SUM(count_number) OVER (PARTITION BY kind, count_value) AS count_total
            FROM count_each
            WHERE count_value IS NOT NULL
        ),
        count_placed AS (
            SELECT
                kind, count_value, count_week, count_event, count_number,
                DENSE_RANK() OVER (
                    PARTITION BY kind ORDER BY count_total DESC, count_value
                ) AS count_place
            FROM count_all
        )
        SELECT kind, count_value, count_week, count_event, count_number
        FROM count_placed
        WHERE count_place <= {most}
        UNION ALL
        SELECT -1, 'all', count_week, count_event, {number}
        FROM count_rows
        GROUP BY count_week, count_event
    """)
    for at, name, start, event, found in asked.db.execute(query, values):
        group = None if int(at) < 0 else (properties[int(at)], str(name))
        if (its_week := weeks.at(start)) is not None:
            yield group, its_week, event, int(found)

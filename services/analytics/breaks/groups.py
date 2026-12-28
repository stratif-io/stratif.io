"""The properties that make groups of people, to compare them with each other."""

from collections.abc import Mapping, Sequence

from fastapi import HTTPException

from services.analytics.analyses.asked import Asked
from services.analytics.breaks.weeks import DAY, WEEK, Weeks
from services.analytics.discovery.unknown.names import is_client_name, is_personal

READ = 4  # weeks, the last ones: what an application says of its people changes
# Properties. A platform has a few values and a client is one of hundreds: half of the
# places are for each kind.
MOST = 10
# A person has a day when they come. The property is known on this share of these days,
# and says a single thing on this share of them: a page or a price changes at each event.
KNOWN, SINGLE = 0.3, 0.9
# With more values than this for each person, there is nobody to compare.
VALUES = 0.5


def groups_of(asked: Asked, weeks: Weeks) -> tuple[list[str], list[str]]:
    """``platform``, ``country``, ``plan``: not what each person does, nor their name.

    Then all the properties that can be read, and that are not about a single person.
    """
    names = [
        name
        for name in asked.db.get_custom_prop_exprs()
        if is_client_name(name) or not is_personal(name)
    ]
    try:
        return _among(asked, weeks, names), names
    except HTTPException:
        # A name that the engine cannot write, a column that is gone: the others are fine.
        names = [name for name in names if _can_read(asked, name)]
        return _among(asked, weeks, names), names


def _can_read(asked: Asked, name: str) -> bool:
    query = f"SELECT {asked.text_of(name)} FROM events WHERE 1 = 0"
    try:
        asked.db.execute(*asked.query(query))
    except HTTPException:
        return False
    return True


def _among(asked: Asked, weeks: Weeks, names: Sequence[str]) -> list[str]:
    if not names:
        return []
    first = weeks.last - READ * WEEK + DAY
    texts = [asked.text_of(name) for name in names]
    ends = ",\n                ".join(
        f"MIN({text}) AS low_{at}, MAX({text}) AS high_{at}"
        for at, text in enumerate(texts)
    )
    counts = ",\n            ".join(
        f"COUNT(low_{at}), "
        f"SUM(CASE WHEN low_{at} = high_{at} THEN 1 ELSE 0 END), "
        f"COUNT(DISTINCT low_{at})"
        for at in range(len(names))
    )
    query, values = asked.query(f"""
        SELECT
            COUNT(*), COUNT(DISTINCT user_id),
            {counts}
        FROM (
            SELECT
                user_id, DATE(timestamp) AS day,
                {ends}
            FROM events
            WHERE {asked.between(str(first), str(weeks.last))}
                AND {asked.fits} AND user_id IS NOT NULL
            GROUP BY user_id, DATE(timestamp)
        ) AS each_day
    """)
    [(days, people, *numbers)] = asked.db.execute(query, values)
    counts = [int(number or 0) for number in numbers]
    counted = {
        name: (counts[3 * at], counts[3 * at + 1], counts[3 * at + 2])
        for at, name in enumerate(names)
    }
    return that_say_who(counted, days=int(days), people=int(people))


def that_say_who(
    counted: Mapping[str, tuple[int, int, int]], *, days: int, people: int
) -> list[str]:
    """The properties that people share, among all the days when somebody came.

    Each one has the days when it is known, those when it says a single thing, and how
    many things it says.
    """
    found = sorted(
        (values, name)
        for name, (known, single, values) in counted.items()
        if known >= KNOWN * days
        and single >= SINGLE * known
        and 2 <= values <= VALUES * people
    )
    names = [name for _, name in found]
    half = MOST // 2
    return names if len(names) <= MOST else names[:half] + names[-half:]

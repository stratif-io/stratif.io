"""What a setup gives, before it is saved."""

from datetime import UTC, datetime, timedelta

from pydantic import BaseModel

from services.analytics.services.analytics_db import AnalyticsDatabase

MOST_COMMON = 12
# From these on, people who arrive together did not come by themselves.
CROWD, SHARE = 10, 0.05


class Action(BaseModel):
    name: str
    events: int
    people: int


class Preview(BaseModel):
    events: int
    people: int
    first: str | None
    last: str | None
    # The most common ones, and how many there are.
    actions: list[Action]
    kinds: int


def preview(db: AnalyticsDatabase) -> Preview:
    actions = db.execute(
        "SELECT event_name, COUNT(*), COUNT(DISTINCT user_id), MIN(timestamp), "
        "MAX(timestamp) FROM events GROUP BY event_name ORDER BY 2 DESC, 1"
    )
    people = db.execute("SELECT COUNT(DISTINCT user_id) FROM events")[0][0]
    return Preview(
        events=sum(events for _, events, *_ in actions),
        people=people,
        first=min((_moment(first) for *_, first, _ in actions if first), default=None),
        last=max((_moment(last) for *_, last in actions if last), default=None),
        actions=[
            Action(name=str(name), events=events, people=people)
            for name, events, people, *_ in actions[:MOST_COMMON]
        ],
        kinds=len(actions),
    )


def warnings(db: AnalyticsDatabase, preview: Preview) -> list[str]:
    """What is in the data, and would mislead people who read the pages."""
    found = []
    together = db.execute(
        "SELECT arrival, COUNT(*) FROM (SELECT MIN(timestamp) AS arrival FROM events "
        "GROUP BY user_id) AS arrivals GROUP BY arrival ORDER BY 2 DESC LIMIT 1"
    )
    for arrival, count in together:
        if count >= CROWD and count > SHARE * preview.people:
            found.append(
                f"{count:,} people out of {preview.people:,} start at the same second, "
                f"on {_moment(arrival)[:10]}. This looks like an import: they were "
                "probably there before."
            )
    tomorrow = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    if preview.last and preview.last > tomorrow:
        found.append(
            f"The last action is on {preview.last[:10]}: some dates are in the future."
        )
    return found


def _moment(value: object) -> str:
    return str(value)[:19].replace(" ", "T")

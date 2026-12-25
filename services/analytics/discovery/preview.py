"""What a setup gives, before it is saved."""

from pydantic import BaseModel

from services.analytics.services.analytics_db import AnalyticsDatabase

MOST_COMMON = 12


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


def _moment(value: object) -> str:
    return str(value)[:19].replace(" ", "T")

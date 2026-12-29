"""What a setup gives, before it is saved."""

from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ConfigDict

from services.analytics.backends.base import TooMuchToRead
from services.analytics.services.analytics_db import AnalyticsDatabase

MOST_COMMON = 12
# From these on, people who arrive together did not come by themselves.
CROWD, SHARE = 10, 0.05
A_MONTH = timedelta(days=30)


class Action(BaseModel):
    model_config = ConfigDict(use_attribute_docstrings=True)

    name: str
    """What people do."""
    events: int
    """How many times."""
    people: int
    """How many people."""


class Preview(BaseModel):
    model_config = ConfigDict(use_attribute_docstrings=True)

    events: int
    """How many events there are."""
    people: int
    """How many people did them."""
    first: str | None
    """When the first one was done."""
    last: str | None
    """When the last one was done."""
    since: str | None
    """The first day that was read, when it is not the whole history."""
    actions: list[Action]
    """The most common ones."""
    kinds: int
    """How many there are in all."""


def preview(db: AnalyticsDatabase, since: datetime | None = None) -> Preview:
    """The whole history, or its end where a query is paid by what it reads."""
    try:
        return _read(db, since)
    except TooMuchToRead:
        last = None if since else db.execute("SELECT MAX(timestamp) FROM events")[0][0]
        if not last:
            raise
    return _read(db, last - A_MONTH)


def _read(db: AnalyticsDatabase, since: datetime | None) -> Preview:
    events, params = "FROM events", []
    if since:
        events, params = f"{events} WHERE timestamp >= ?", [str(since)]
    actions = db.execute(
        "SELECT event_name, COUNT(*), COUNT(DISTINCT user_id), MIN(timestamp), "
        f"MAX(timestamp) {events} GROUP BY event_name ORDER BY 2 DESC, 1",
        params,
    )
    people = db.execute(f"SELECT COUNT(DISTINCT user_id) {events}", params)[0][0]
    return Preview(
        events=sum(events for _, events, *_ in actions),
        people=people,
        first=min((_moment(first) for *_, first, _ in actions if first), default=None),
        last=max((_moment(last) for *_, last in actions if last), default=None),
        since=_moment(since) if since else None,
        actions=[
            Action(name=str(name), events=events, people=people)
            for name, events, people, *_ in actions[:MOST_COMMON]
        ],
        kinds=len(actions),
    )


def warnings(db: AnalyticsDatabase, preview: Preview) -> list[str]:
    """What is in the data, and would mislead people who read the pages."""
    if preview.since:
        found = [
            f"These numbers start on {preview.since[:10]}: reading everything would "
            "cost more. The pages read the period that you choose."
        ]
    else:
        found = _imports(db, preview)
    tomorrow = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    if preview.last and preview.last > tomorrow:
        found.append(
            f"The last action is on {preview.last[:10]}: some dates are in the future."
        )
    return found


def _imports(db: AnalyticsDatabase, preview: Preview) -> list[str]:
    together = db.execute(
        "SELECT arrival, COUNT(*) FROM (SELECT MIN(timestamp) AS arrival FROM events "
        "GROUP BY user_id) AS arrivals GROUP BY arrival ORDER BY 2 DESC LIMIT 1"
    )
    return [
        f"{count:,} people out of {preview.people:,} start at the same second, "
        f"on {_moment(arrival)[:10]}. This looks like an import: they were "
        "probably there before."
        for arrival, count in together
        if count >= CROWD and count > SHARE * preview.people
    ]


def _moment(value: object) -> str:
    return str(value)[:19].replace(" ", "T")

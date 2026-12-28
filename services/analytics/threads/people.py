"""The people of a thread, on every page: the events of the others are not there."""

from services.analytics.analyses.asked import Asked
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.threads.lines import lines
from services.analytics.threads.stitches import read_threads


def keep_only(db: AnalyticsDatabase, text: str) -> None:
    """Whatever asks this database next is about the people at the end of these threads."""
    steps, values, kept = [], [], []
    for number, who in enumerate(read_threads(text)):
        asked = Asked(db, {}, who.start, who.end, who.filters)
        # Not the names of the thread that a page can follow among these people.
        word = f"among_{number}"
        last = lines(asked, who.thread, events=db.everybody, word=word, compare=False)
        sql, given = asked.query(", ".join(last.steps))
        steps.append(sql)
        values.extend(given)
        kept.append(f"user_id IN (SELECT line_person FROM {last.name})")
    if steps:
        db.only(", ".join(steps), " AND ".join(kept), values)

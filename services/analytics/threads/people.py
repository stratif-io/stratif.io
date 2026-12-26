"""The people of a thread, on every page: the events of the others are not there."""

from services.analytics.analyses.asked import Asked
from services.analytics.services.analytics_db import AnalyticsDatabase
from services.analytics.threads.lines import lines
from services.analytics.threads.stitches import read_thread


def keep_only(db: AnalyticsDatabase, text: str) -> None:
    """Whatever asks this database next is about the people at the end of the thread."""
    who = read_thread(text)
    asked = Asked(db, {}, who.start, who.end, who.filters)
    # Not the names of the thread that a page can follow among these people.
    last = lines(asked, who.thread, events=db.everybody, word="among", compare=False)
    steps, values = asked.query(", ".join(last.steps))
    db.only(steps, f"SELECT line_person FROM {last.name}", values)

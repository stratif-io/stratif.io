"""The properties worth looking at first, among those of a connection."""

from services.analytics.services.analytics_db import AnalyticsDatabase

MOST = 5
# What says who people are comes before what says what they did.
FIRST = ("geography", "marketing", "device", "user")


def main_properties(db: AnalyticsDatabase) -> list[str]:
    """The filters chosen in the setup, or the properties that say who people are."""
    known = db.get_custom_properties()
    named = {one["id"]: one["name"] for one in known}
    refs = [named.get(ref) for ref in db.get_filter_exprs()]
    kinds = {one["name"]: one.get("category") for one in known}

    def place(name: str) -> int:
        kind = kinds[name]
        return FIRST.index(kind) if kind in FIRST else len(FIRST)

    chosen = [name for name in refs if name] or [
        name for name, kind in kinds.items() if kind in FIRST[:-1]
    ]
    return sorted(chosen, key=place)[:MOST]

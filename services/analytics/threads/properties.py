"""The properties worth looking at first, among those of a connection."""

from services.analytics.services.analytics_db import AnalyticsDatabase

MOST = 5
# What says who somebody is, when nobody has chosen the filters of the connection.
FIRST = ("geography", "marketing", "device")


def main_properties(db: AnalyticsDatabase) -> list[str]:
    """The filters chosen in the setup, or one property of each kind."""
    named = {one["id"]: one["name"] for one in db.get_custom_properties()}
    refs = [named.get(ref) for ref in db.get_filter_exprs()]
    chosen = [name for name in refs if name]
    if not chosen:
        kinds = {
            one["category"]: one["name"] for one in reversed(db.get_custom_properties())
        }
        chosen = [kinds[kind] for kind in FIRST if kind in kinds]
    return chosen[:MOST]

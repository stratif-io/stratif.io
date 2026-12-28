"""Threads: some people, then a part of them, then a part of these.

Each stitch is a condition about a person. ``stitches`` has them, ``lines`` writes the
people that they keep, and ``looks`` what can be said of these people, which gives the
stitches that can come next. ``story`` says where to start: what happened, and when.
"""

from services.analytics.threads.looks import follow
from services.analytics.threads.people import keep_only
from services.analytics.threads.stitches import read_stitches
from services.analytics.threads.story import tell

__all__ = ["follow", "keep_only", "read_stitches", "tell"]

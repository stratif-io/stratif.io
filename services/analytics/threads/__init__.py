"""Threads: some people, then a part of them, then a part of these.

Each stitch is a condition about a person. ``stitches`` has them, ``lines`` writes the
people that they keep, and ``looks`` what can be said of these people, which gives the
stitches that can come next.
"""

from services.analytics.threads.looks import follow
from services.analytics.threads.people import keep_only
from services.analytics.threads.properties import main_properties
from services.analytics.threads.stitches import read_stitches

__all__ = ["follow", "keep_only", "main_properties", "read_stitches"]

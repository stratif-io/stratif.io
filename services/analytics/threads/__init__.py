"""Threads: some people, then a part of them, then a part of these.

Each stitch is a condition about a person. ``stitches`` has them, ``lines`` writes the
people that they keep, and ``looks`` what can be said of these people, which gives the
stitches that can come next.
"""

from services.analytics.threads.looks import follow
from services.analytics.threads.properties import main_properties
from services.analytics.threads.stitches import read_thread

__all__ = ["follow", "main_properties", "read_thread"]

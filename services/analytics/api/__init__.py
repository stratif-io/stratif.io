"""API package for stratif.io Analytics."""

from .analyses import router as analyses_router
from .breaks import router as breaks_router
from .connections import router as connections_router
from .conversion import router as conversion_router
from .events import router as events_router
from .loyalty import router as loyalty_router
from .mission_control import router as mission_control_router
from .paths import router as paths_router
from .people import router as people_router
from .pivot import router as pivot_router
from .query_studio import router as query_studio_router
from .retention import router as retention_router
from .sessions import router as sessions_router
from .simulator import router as simulator_router
from .story import router as story_router
from .thread import router as thread_router

__all__ = [
    "analyses_router",
    "breaks_router",
    "events_router",
    "retention_router",
    "paths_router",
    "conversion_router",
    "pivot_router",
    "connections_router",
    "sessions_router",
    "loyalty_router",
    "mission_control_router",
    "query_studio_router",
    "people_router",
    "simulator_router",
    "story_router",
    "thread_router",
]

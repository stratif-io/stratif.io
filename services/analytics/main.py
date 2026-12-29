import traceback
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, TypedDict

import structlog
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from services.analytics.backends.base import TooMuchToRead
from services.analytics.config import settings
from services.analytics.core.auth import KEY_WHEN_ASKED
from services.analytics.core.frontend import serve_frontend
from services.analytics.core.logging import setup_logging
from services.analytics.core.middleware import AccessLogMiddleware, RequestIdMiddleware
from services.analytics.core.rate_limit import limiter
from services.analytics.core.reference import ABOUT, SECTIONS

# Configure logging immediately so every logger created during import respects the level.
setup_logging(settings.log_level, settings.log_format)

log = structlog.get_logger(__name__)


class APITrailingSlashMiddleware(BaseHTTPMiddleware):
    """Rewrite the specific API collection paths that are registered with a trailing slash."""

    _TRAILING_SLASH_PATHS = {"/api/connections"}

    async def dispatch(self, request: Request, call_next):
        if request.scope["path"] in self._TRAILING_SLASH_PATHS:
            request.scope["path"] += "/"
        return await call_next(request)


from services.analytics.api import (  # noqa: E402
    analyses_router,
    breaks_router,
    connections_router,
    conversion_router,
    events_router,
    loyalty_router,
    mission_control_router,
    paths_router,
    people_router,
    pivot_router,
    query_studio_router,
    retention_router,
    sessions_router,
    simulator_router,
    story_router,
    thread_router,
)
from services.analytics.api.described import described  # noqa: E402
from services.analytics.product_db import (  # noqa: E402
    close_product_db,
    init_product_db,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_product_db()
    try:
        yield
    finally:
        await close_product_db()


app = FastAPI(
    title="stratif.io",
    version=settings.version,
    description=ABOUT,
    openapi_tags=SECTIONS,
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None,
    openapi_url="/openapi.json",  # the page /reference is made from it
    dependencies=KEY_WHEN_ASKED,
    lifespan=lifespan,
)


app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # ty: ignore[invalid-argument-type]


@app.exception_handler(TooMuchToRead)
async def too_much_to_read_handler(_: Request, stopped: TooMuchToRead) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(stopped)})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    if isinstance(exc, HTTPException):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    log.error(
        "unhandled_exception",
        path=request.url.path,
        error=str(exc),
        traceback=traceback.format_exc(),
    )
    detail = str(exc) if settings.debug and str(exc) else "Internal server error"
    return JSONResponse(
        status_code=500,
        content={"detail": detail},
    )


app.add_middleware(AccessLogMiddleware)  # outermost — logs all responses including 429s
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(APITrailingSlashMiddleware)
app.add_middleware(RequestIdMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# The reference lists them in this order.
app.include_router(mission_control_router)
app.include_router(story_router)
app.include_router(breaks_router)
app.include_router(people_router)
app.include_router(thread_router)
app.include_router(events_router)
app.include_router(analyses_router)
app.include_router(retention_router)
app.include_router(loyalty_router)
app.include_router(conversion_router)
app.include_router(paths_router)
app.include_router(pivot_router)
app.include_router(sessions_router)
app.include_router(query_studio_router)
app.include_router(connections_router)
app.include_router(simulator_router)


@app.get("/api/reference", include_in_schema=False)
async def former_reference() -> RedirectResponse:
    return RedirectResponse("/reference")


@described
class Health(TypedDict):
    status: Literal["ok"]
    """The server is there. It says nothing of the databases."""
    version: str
    """The version of stratif.io."""


@app.get("/api/health", tags=["Setup"], summary="The version of the server")
async def health() -> Health:
    """Whether the server answers, and which version it is."""
    return {"status": "ok", "version": settings.version}


serve_frontend(app, Path(__file__).parents[2] / "dist")

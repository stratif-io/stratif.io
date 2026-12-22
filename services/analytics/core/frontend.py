"""Serve the built frontend from the API process: no web server to configure."""

from pathlib import Path

from fastapi import FastAPI
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import Response
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

# Vite puts a hash of the content in these names: a URL never changes meaning.
HASHED = "assets/"
FOREVER = "public, max-age=31536000, immutable"


class SinglePageApp(StaticFiles):
    """Static files, and the app for any other URL."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or path.startswith((HASHED, "api/")):
                raise
            response = await super().get_response("index.html", scope)
        cache = FOREVER if path.startswith(HASHED) else "no-cache"
        response.headers["Cache-Control"] = cache
        return response


def serve_frontend(app: FastAPI, dist: Path) -> None:
    """Serve ``dist`` for every URL the API does not handle. Call it last.

    Without a build it does nothing: in development, Vite serves the frontend.
    """
    if not dist.exists():
        return
    app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
    app.mount("/", SinglePageApp(directory=dist, html=True), name="frontend")

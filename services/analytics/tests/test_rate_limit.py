"""What is asked too often is refused: a connection is tested ten times a minute."""

import pytest
from fastapi import FastAPI, Request, Response
from fastapi.testclient import TestClient
from slowapi import Limiter
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from services.analytics.api.refusals import refuse


@pytest.fixture()
def limited() -> TestClient:
    """An app of its own: the others still have their ten times."""
    limiter = Limiter(key_func=get_remote_address, headers_enabled=True)
    app = FastAPI()
    app.state.limiter = limiter
    refuse(app)
    app.add_middleware(SlowAPIMiddleware)

    @app.get("/limited")
    @limiter.limit("2/minute")
    async def limited_endpoint(request: Request, response: Response):
        return {"ok": True}

    return TestClient(app, raise_server_exceptions=False)


def test_the_third_time_is_refused(limited):
    assert [limited.get("/limited").status_code for _ in range(2)] == [200, 200]
    refused = limited.get("/limited")
    assert refused.status_code == 429
    assert refused.json() == {"detail": "Too often: 2 per 1 minute at most"}
    assert int(refused.headers["Retry-After"]) <= 60


def test_an_answer_says_how_many_are_left(limited):
    headers = limited.get("/limited").headers
    assert (headers["X-RateLimit-Limit"], headers["X-RateLimit-Remaining"]) == (
        "2",
        "1",
    )

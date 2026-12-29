import re

import pytest
from fastapi import Depends, FastAPI
from starlette.testclient import TestClient

from services.analytics.config import settings
from services.analytics.core.auth import get_current_user
from services.analytics.main import app as whole_app
from services.analytics.product_db.deps import get_db


def _make_app_with_auth():
    app = FastAPI()

    @app.get("/protected")
    async def protected(user=Depends(get_current_user)):  # noqa: B008
        return {"ok": True}

    return app


async def _noop_db():
    yield None


def test_auth_disabled_allows_all_requests(monkeypatch):
    from services.analytics import config

    monkeypatch.setattr(config.settings, "auth_enabled", False)
    app = _make_app_with_auth()
    app.dependency_overrides[get_db] = _noop_db
    client = TestClient(app)
    resp = client.get("/protected")
    assert resp.status_code == 200


def test_auth_enabled_rejects_missing_key(monkeypatch):
    from services.analytics import config

    monkeypatch.setattr(config.settings, "auth_enabled", True)
    monkeypatch.setattr(config.settings, "api_key", "secret")
    app = _make_app_with_auth()
    app.dependency_overrides[get_db] = _noop_db
    client = TestClient(app)
    resp = client.get("/protected")
    assert resp.status_code == 401


def test_auth_enabled_accepts_correct_key(monkeypatch):
    from services.analytics import config

    monkeypatch.setattr(config.settings, "auth_enabled", True)
    monkeypatch.setattr(config.settings, "api_key", "secret")
    app = _make_app_with_auth()
    app.dependency_overrides[get_db] = _noop_db
    client = TestClient(app)
    resp = client.get("/protected", headers={"X-API-Key": "secret"})
    assert resp.status_code == 200


def test_request_id_header_present_in_response():
    from services.analytics.main import app

    client = TestClient(app)
    resp = client.get("/api/health")
    assert "X-Request-ID" in resp.headers
    # Verify it looks like a UUID
    import uuid

    uuid.UUID(resp.headers["X-Request-ID"])  # raises if invalid


@pytest.mark.parametrize(
    ("way", "path"),
    [
        (way, path)
        for path, ways in whole_app.openapi()["paths"].items()
        for way in ways
        if path != "/api/health"  # it only says that the server is there
    ]
    + [("get", "/api/simulator/presets"), ("get", "/api/analyses/habits")],
)
def test_every_address_asks_for_the_key(monkeypatch, way, path):
    monkeypatch.setattr(settings, "auth_enabled", True)
    monkeypatch.setattr(settings, "api_key", "secret")
    answer = TestClient(whole_app).request(way, re.sub(r"{\w+}", "one", path))
    assert (answer.status_code, answer.json()) == (401, {"detail": "Invalid API key"})

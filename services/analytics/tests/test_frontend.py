"""Serving the built frontend: routing, caching and compression."""

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from services.analytics.core.frontend import serve_frontend

SCRIPT = "console.log('stratif.io');" * 100


@pytest.fixture
def client(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<title>app</title>")
    (dist / "privacy.html").write_text("<title>privacy</title>")
    (dist / "favicon.svg").write_text("<svg/>")
    (dist / "assets" / "index-abc123.js").write_text(SCRIPT)
    (tmp_path / "secret.txt").write_text("secret")
    app = FastAPI()

    @app.get("/api/ping")
    def ping():
        return "pong"

    serve_frontend(app, dist)
    return TestClient(app)


@pytest.mark.parametrize("path", ["/", "/dashboard", "/people/42?tab=events"])
def test_every_page_is_the_single_page_app(client, path):
    response = client.get(path)
    assert response.text == "<title>app</title>"
    assert response.headers["cache-control"] == "no-cache"


def test_a_prerendered_page_wins_over_the_app(client):
    assert client.get("/privacy").text == "<title>privacy</title>"


def test_files_at_the_root_are_served(client):
    response = client.get("/favicon.svg")
    assert response.headers["content-type"].startswith("image/svg+xml")


def test_hashed_assets_are_cached_forever(client):
    response = client.get("/assets/index-abc123.js")
    assert response.headers["cache-control"] == "public, max-age=31536000, immutable"


def test_assets_are_compressed(client):
    response = client.get("/assets/index-abc123.js")
    assert response.headers["content-encoding"] == "gzip"
    assert response.text == SCRIPT


@pytest.mark.parametrize("path", ["/assets/old-chunk.js", "/api/unknown"])
def test_missing_assets_and_routes_are_not_the_app(client, path):
    assert client.get(path).status_code == 404


def test_the_api_keeps_working(client):
    assert client.get("/api/ping").json() == "pong"


@pytest.mark.parametrize("path", ["/../secret.txt", "/%2e%2e/secret.txt"])
def test_nothing_outside_the_build_is_served(client, path):
    assert "secret" not in client.get(path).text


def test_without_a_build_the_api_still_answers(tmp_path):
    """In development Vite serves the frontend."""
    app = FastAPI()
    app.get("/api/ping")(lambda: "pong")
    serve_frontend(app, tmp_path / "dist")
    assert TestClient(app).get("/api/ping").json() == "pong"

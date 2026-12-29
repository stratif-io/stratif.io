"""The demo, as deployed: its own process, on data it cannot change."""

import os
import socket
import subprocess
import sys
from pathlib import Path

import httpx2
import pytest

HERE = Path(__file__).parent
pytestmark = pytest.mark.xdist_group("demo")  # one server for all of them


@pytest.fixture(scope="module")
def demo(tmp_path_factory):
    data = tmp_path_factory.mktemp("data")
    env = {"PATH": os.environ["PATH"], "STRATIFIO_DATA_DIR": str(data)}
    prepare = [sys.executable, "server.py", "40", "10"]
    subprocess.run(prepare, env=env, cwd=HERE, check=True)
    subprocess.run(["chmod", "-R", "a-w", data], check=True)

    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    serve = [sys.executable, "-m", "uvicorn", "server:app", "--port", str(port)]
    of_the_image = {
        "STRATIFIO_PRODUCT_DB_URL": f"sqlite+aiosqlite:///{data}/elsewhere.db",
        "STRATIFIO_ENCRYPTION_KEY": "a-key-that-the-demo-does-not-need",
        "STRATIFIO_AUTH_ENABLED": "true",
        "STRATIFIO_API_KEY": "only-for-the-owner",
    }
    server = subprocess.Popen(serve, env=env | of_the_image, cwd=HERE)
    until_ready = httpx2.HTTPTransport(retries=6)  # after 0, 0.5, 1, 2, 4... seconds
    url = f"http://127.0.0.1:{port}"
    try:
        with httpx2.Client(base_url=url, transport=until_ready, timeout=30) as client:
            yield client
    finally:
        server.terminate()
        server.wait()
        subprocess.run(["chmod", "-R", "u+w", data], check=True)


def ask(demo, sql: str) -> dict:
    return demo.post("/api/query-studio/execute", json={"sql": sql}).json()


def test_the_sample_is_the_only_connection(demo):
    connections = demo.get("/api/connections/").json()
    assert [c["name"] for c in connections] == ["Sample DuckDB"]


def test_a_program_can_ask_without_a_key(demo):
    """The code to copy sends one when the reference says that there is one."""
    assert "securitySchemes" not in demo.get("/openapi.json").json()["components"]


def test_the_last_week_has_data(demo):
    sql = "SELECT count(*) > 0 FROM events WHERE timestamp > now() - INTERVAL 7 DAY"
    assert ask(demo, sql)["rows"] == [[True]]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/api/connections"),
        ("POST", "/api/connections/"),
        ("PATCH", "/api/connections/any"),
        ("DELETE", "/api/connections/any"),
        ("PUT", "/api/connections/any/schema"),
        ("PUT", "/api/connections/any/filters"),
    ],
)
def test_visitors_cannot_change_the_connection(demo, method, path):
    response = demo.request(method, path, json={})
    assert response.status_code == 403
    assert response.json() == {"detail": "The demo is read-only"}


def test_the_app_can_ask_whether_the_sample_answers(demo):
    """It does after a question that took too long, and that changes nothing."""
    [sample] = demo.get("/api/connections/").json()
    answer = demo.post(f"/api/connections/{sample['id']}/test")
    assert (answer.status_code, answer.json()["ok"]) == (200, True)


@pytest.mark.parametrize(
    ("sql", "reason"),
    [
        ("CREATE TABLE mine AS SELECT 1", "read-only"),
        ("SELECT * FROM read_text('/etc/hosts')", "disabled by configuration"),
        ("SET memory_limit = '100GB'", "locked"),
    ],
)
def test_visitors_write_sql_about_the_sample_only(demo, sql, reason):
    answer = ask(demo, sql)
    assert answer["rows"] == []
    assert reason in answer["error"]

"""Tries the image of the demo with the limits it has on the server.

    IMAGE=stratifio-demo:test uv run pytest apps/demo/test_image.py

Only Docker is needed. What the test creates is removed at the end.
"""

import os
import subprocess
import time
from datetime import date, timedelta

import httpx2
import pytest

NAME = "stratifio-demo-test"
# Anybody can write SQL here: nothing to write to, and a share of the server
# that leaves room for its neighbours.
LIMITS = [
    *("--user=10001", "--cap-drop=ALL", "--security-opt=no-new-privileges"),
    *("--read-only", "--tmpfs=/tmp", "--cpus=2", "--memory=2g"),
]


def docker(*args: str) -> str:
    run = subprocess.run(["docker", *args], text=True, capture_output=True)
    assert run.returncode == 0, run.stderr
    return run.stdout.strip()


def wait_until_healthy():
    state = "starting"
    while state == "starting":
        time.sleep(0.5)
        state = docker("inspect", "--format={{.State.Health.Status}}", NAME)
    subprocess.run(["docker", "logs", NAME])  # shown if the next line fails
    assert state == "healthy"


@pytest.fixture(scope="module")
def demo():
    options = ["--publish=127.0.0.1::8020", "--env=STRATIFIO_VERSION=v1.2.3"]
    docker("run", "--detach", f"--name={NAME}", *options, *LIMITS, os.environ["IMAGE"])
    try:
        wait_until_healthy()
        yield "http://" + docker("port", NAME, "8020")
    finally:
        docker("rm", "--force", NAME)


def test_it_is_the_demo_and_says_its_version(demo):
    assert "<title>Live demo | stratif.io</title>" in httpx2.get(demo).text
    health = httpx2.get(f"{demo}/api/health").json()
    assert health == {"status": "ok", "version": "v1.2.3"}


def test_it_shows_the_last_week(demo):
    sql = "SELECT count(*) FROM events WHERE timestamp > now() - INTERVAL 7 DAY"
    query = f"{demo}/api/query-studio/execute"
    answer = httpx2.post(query, json={"sql": sql}, timeout=30).json()
    assert answer["rows"][0][0] > 10_000


def test_a_year_of_paths_fits_in_its_memory(demo):
    today = date.today()
    year = {"start_date": str(today - timedelta(days=365)), "end_date": str(today)}
    answer = httpx2.get(f"{demo}/api/path-analysis", params=year, timeout=60)
    assert answer.status_code == 200, answer.text
    assert len(answer.json()["data"]) == 10

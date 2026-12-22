"""Puts the demo online as on the server, while people visit it.

    IMAGE=stratifio-demo:test uv run pytest apps/demo/deploy

The same network and proxy as in production, and the real deploy.sh. Only Docker
is needed. What the test creates is removed at the end, and nothing else.
"""

import os
import subprocess
import threading
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

import httpx2
import pytest

IMAGE = os.environ["IMAGE"]
# The site is deployed by its own repository, in the same project.
SITE = """
services:
  app: {image: "caddy:2-alpine", command: caddy respond, network_mode: none}
"""


def docker(*args: str, given: str | None = None) -> str:
    run = subprocess.run(["docker", *args], input=given, text=True, capture_output=True)
    assert run.returncode == 0, run.stderr
    return run.stdout.strip()


def deploy(image: str = IMAGE) -> subprocess.CompletedProcess:
    env = os.environ | {"IMAGE": image, "VERSION": "v1.2.3"}
    script = Path(__file__).with_name("deploy.sh")
    return subprocess.run([script, "staging"], env=env, text=True, capture_output=True)


def containers(service: str) -> list[str]:
    names = docker("ps", "--all", "--format={{.Names}}").splitlines()
    return [n for n in names if n.startswith("stratifio-") and service in n]


def deployed() -> list[str]:
    return containers("demo")


@pytest.fixture(scope="module")
def network():
    """The one of the server. If this computer already has it, it stays."""
    name = "stratifio-net"
    mine = name not in docker("network", "ls", "--format={{.Name}}").splitlines()
    if mine:
        docker("network", "create", name)
    yield name
    if mine:
        docker("network", "rm", name)


@pytest.fixture(scope="module")
def server(network):
    """The shared server: its proxy, the site, and the demo that Pulumi created."""
    assert containers("") == [], "These are not from this test: remove them first"
    run = ["run", "--detach", f"--network={network}"]
    caddy = ["caddy:2-alpine", "caddy"]
    proxy = "--from=:80", "--to=stratifio-demo-stg:8020"
    try:
        docker("compose", "-p", "stratifio-stg", "-f", "-", "up", "-d", given=SITE)
        docker(*run, "--name=stratifio-demo-stg", *caddy, "respond", "--listen=:8020")
        publish = "--publish=127.0.0.1::80"
        docker(*run, "--name=stratifio-caddy", publish, *caddy, "reverse-proxy", *proxy)
        yield "http://" + docker("port", "stratifio-caddy", "80")
    finally:
        docker("rm", "--force", *containers(""))
        docker("image", "rm", "--force", "stratifio-demo:broken")


@contextmanager
def visitors(server: str):
    """Four people browse the demo for as long as the block runs."""
    answers, leaving = Counter(), threading.Event()

    def browse():
        with httpx2.Client(base_url=server) as browser:
            while not leaving.wait(0.02):
                try:
                    answers[browser.get("/", timeout=10).status_code] += 1
                except httpx2.HTTPError as error:
                    answers[repr(error)] += 1

    people = [threading.Thread(target=browse) for _ in range(4)]
    for person in people:
        person.start()
    yield answers
    leaving.set()
    for person in people:
        person.join()


def without_a_cut(answers: Counter) -> bool:
    return set(answers) == {200} and answers[200] > 100


@pytest.fixture(scope="module")
def first_deployment(server):
    with visitors(server) as answers:
        result = deploy()
    assert result.returncode == 0, result.stdout + result.stderr
    return answers


def test_the_first_deployment_replaces_pulumi_without_a_cut(first_deployment):
    assert deployed() == ["stratifio-stg-demo-1"]
    assert without_a_cut(first_deployment), first_deployment


def test_the_next_ones_replace_the_previous_without_a_cut(server, first_deployment):
    before = deployed()
    with visitors(server) as answers:
        result = deploy()
    assert result.returncode == 0, result.stdout + result.stderr
    assert set(deployed()).isdisjoint(before) and len(deployed()) == 1
    assert without_a_cut(answers), answers


def test_a_version_that_does_not_start_changes_nothing(server, first_deployment):
    broken = f'FROM {IMAGE}\nCMD ["python", "-c", "raise SystemExit(3)"]'
    docker("build", "--tag=stratifio-demo:broken", "-", given=broken)
    before = deployed()
    with visitors(server) as answers:
        result = deploy("stratifio-demo:broken")
    assert result.returncode == 1
    assert (
        "::error::The demo did not start (exit code 3): the previous version stays online"
        in result.stdout
    )
    assert deployed() == before
    assert without_a_cut(answers), answers


def test_the_site_is_left_alone(server):
    site = docker("inspect", "--format={{.Id}} {{.State}}", *containers("app"))
    result = deploy()
    assert (result.returncode, "orphan" in result.stderr) == (0, False)
    after = docker("inspect", "--format={{.Id}} {{.State}}", *containers("app"))
    assert after == site


def test_it_is_the_demo_and_says_its_version(server, first_deployment):
    assert "<title>Live demo | stratif.io</title>" in httpx2.get(server).text
    health = httpx2.get(f"{server}/api/health").json()
    assert health == {"status": "ok", "version": "v1.2.3"}


def test_it_shows_the_last_week(server, first_deployment):
    sql = "SELECT count(*) FROM events WHERE timestamp > now() - INTERVAL 7 DAY"
    query = f"{server}/api/query-studio/execute"
    answer = httpx2.post(query, json={"sql": sql}, timeout=30).json()
    assert answer["rows"][0][0] > 10_000


def test_it_does_not_run_as_root(first_deployment):
    assert docker("exec", *deployed(), "stat", "-c", "%u", "/proc/1") == "10001"

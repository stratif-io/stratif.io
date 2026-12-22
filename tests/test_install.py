"""install.sh, piped into sh as the website says, against a local copy of GitHub.

Needs the network the first time, for uv and Python. Run it with: pytest tests
"""

import json
import os
import shutil
import signal
import socket
import subprocess
import tarfile
import time
import urllib.request
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]
SCRIPT = ROOT / "install.sh"
# Everything a bare machine has: no Python, no openssl, no package manager.
TOOLS = "awk basename cat chmod cp curl cut dirname git grep gzip head id ldd ln ls"
TOOLS += " mkdir mktemp mv rm sed sh sort sysctl tar touch tr uname uniq wc"


def run(*command: str, cwd: Path = ROOT) -> str:
    return subprocess.run(
        command, cwd=cwd, check=True, capture_output=True, text=True
    ).stdout


def git(hub: Path, *args: str) -> None:
    run("git", "-c", "user.name=t", "-c", "user.email=t@t", *args, cwd=hub)


def publish(hub: Path, version: str) -> None:
    """Tag the hub and attach the interface, as the release workflow does."""
    git(hub, "commit", "-qm", version, "--allow-empty")
    git(hub, "tag", version)
    release = hub / "releases" / "download" / version
    (release / "dist").mkdir(parents=True)
    (release / "dist" / "index.html").write_text(f"interface {version}")
    with tarfile.open(release / "frontend.tar.gz", "w:gz") as archive:
        archive.add(release / "dist", "dist")


@pytest.fixture(scope="module")
def hub(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Two releases of this checkout, laid out like github.com does."""
    hub = tmp_path_factory.mktemp("hub")
    for name in run("git", "ls-files", "-co", "--exclude-standard").splitlines():
        if (ROOT / name).is_file():
            (hub / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / name, hub / name)
    git(hub, "init", "-q")
    git(hub, "add", "-Af")
    publish(hub, "v0.0.1")
    publish(hub, "v0.0.2")
    return hub


@pytest.fixture
def machine(tmp_path: Path, hub: Path) -> dict[str, str]:
    """The environment of someone who has never installed anything."""
    (tmp_path / "bin").mkdir()
    for tool in ["uv", *TOOLS.split()]:
        if found := shutil.which(tool):
            (tmp_path / "bin" / tool).symlink_to(found)
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    return {
        "HOME": str(tmp_path),
        "PATH": str(tmp_path / "bin"),
        "STRATIFIO_REPO_URL": f"file://{hub}",
        "STRATIFIO_PORT": str(port),
        "STRATIFIO_SAMPLE_DATA": "false",
        # Only to go faster: what uv downloads is shared with the other runs.
        "UV_CACHE_DIR": run("uv", "cache", "dir").strip(),
        "UV_PYTHON_INSTALL_DIR": run("uv", "python", "dir").strip(),
    }


def is_open(port: str) -> bool:
    with socket.socket() as probe:
        return probe.connect_ex(("127.0.0.1", int(port))) == 0


@contextmanager
def installed(machine: dict[str, str], version: str, port: str) -> Generator[str]:
    """Pipe install.sh into sh, wait for the server, and stop it at the end."""
    with SCRIPT.open() as script:
        process = subprocess.Popen(
            ["sh"],
            stdin=script,
            env={**machine, "STRATIFIO_VERSION": version},
            start_new_session=True,
        )
    try:
        deadline = time.monotonic() + 300  # a busy computer is not a failure
        while not is_open(port):
            assert process.poll() is None, "the installer stopped before the server ran"
            assert time.monotonic() < deadline, "the server does not answer"
            time.sleep(0.2)
        yield f"http://127.0.0.1:{port}"
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
        process.wait(10)


def get(url: str) -> str:
    with urllib.request.urlopen(url, timeout=10) as response:
        return response.read().decode()


def read(url: str, connection: str) -> dict:
    """The saved credentials: only the key they were saved with opens them."""
    return json.loads(get(f"{url}/api/connections/{connection}/credentials"))["fields"]


def add_connection(url: str) -> str:
    body = {"name": "Mine", "db_type": "sqlite", "credentials": {"file_path": "/x"}}
    request = urllib.request.Request(
        f"{url}/api/connections/",
        json.dumps(body).encode(),
        {"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)["id"]


def test_git_and_curl_are_enough(machine, tmp_path):
    (tmp_path / "bin/uv").unlink()
    port = machine["STRATIFIO_PORT"]
    with installed(machine, "v0.0.1", port) as url:
        assert json.loads(get(f"{url}/api/health")) == {
            "status": "ok",
            "version": "v0.0.1",
        }
        assert get(url) == "interface v0.0.1"


def test_an_update_keeps_settings_and_connections(machine):
    port = machine["STRATIFIO_PORT"]
    with installed(machine, "v0.0.1", port) as url:
        connection = add_connection(url)
    del machine["STRATIFIO_PORT"]
    with installed(machine, "v0.0.2", port) as url:
        assert json.loads(get(f"{url}/api/health"))["version"] == "v0.0.2"
        assert read(url, connection) == {"file_path": "/x"}


def test_an_install_from_before_v0_42_keeps_its_port(machine, tmp_path):
    port = machine.pop("STRATIFIO_PORT")
    start = tmp_path / ".stratifio" / "start.sh"
    start.parent.mkdir()
    start.write_text(
        f'exec ".venv/bin/uvicorn" services.analytics.main:app --port {port} --log-level error\n'
    )
    with installed(machine, "v0.0.1", port) as url:
        assert json.loads(get(f"{url}/api/health"))["status"] == "ok"


def test_moving_the_data_directory_takes_the_connections_along(machine, tmp_path):
    port = machine["STRATIFIO_PORT"]
    with installed(machine, "v0.0.1", port) as url:
        connection = add_connection(url)
    machine["STRATIFIO_DATA_DIR"] = str(tmp_path / "elsewhere")
    with installed(machine, "v0.0.1", port) as url:
        assert read(url, connection) == {"file_path": "/x"}


def test_every_version_runs_its_own_installer(machine, tmp_path, hub):
    git(hub, "checkout", "-q", "--orphan", "past")
    (hub / "install.sh").write_text('echo "$STRATIFIO_VERSION" > "$HOME/ran"\n')
    git(hub, "add", "install.sh")
    git(hub, "commit", "-qm", "past")
    git(hub, "tag", "v0.0.0")
    script = subprocess.run(
        ["sh"],
        input=SCRIPT.read_text(),
        env={**machine, "STRATIFIO_VERSION": "v0.0.0"},
        text=True,
    )
    assert script.returncode == 0
    assert (tmp_path / "ran").read_text() == "v0.0.0\n"


def test_a_download_cut_halfway_changes_nothing(machine, tmp_path):
    whole = SCRIPT.read_text()
    script = subprocess.run(
        ["sh"],
        input=whole[: len(whole) * 2 // 3],
        env={**machine, "STRATIFIO_VERSION": "v0.0.1"},
        text=True,
        timeout=30,
    )
    assert script.returncode != 0
    assert not (tmp_path / ".stratifio").exists()


@pytest.mark.parametrize(
    "platform",
    [
        "x86_64-apple-darwin",
        "aarch64-apple-darwin",
        "x86_64-unknown-linux-gnu",
        "aarch64-unknown-linux-gnu",
    ],
)
def test_no_package_needs_a_compiler(platform, tmp_path):
    options = "--frozen --no-dev --no-install-project --no-build --dry-run"
    env = {
        "UV_PROJECT_ENVIRONMENT": str(tmp_path / "empty"),
        "MACOSX_DEPLOYMENT_TARGET": "14.0",  # the oldest we support, see the docs
    }
    sync = subprocess.run(
        ["uv", "sync", *options.split(), "--python-platform", platform],
        cwd=ROOT,
        env={**os.environ, **env},
        capture_output=True,
        text=True,
    )
    assert sync.returncode == 0, sync.stderr

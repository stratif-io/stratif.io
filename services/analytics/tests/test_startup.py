"""stratif.io starts with no configuration, and keeps what it generated."""

import os
import socket
import stat
import subprocess
import sys
import time

import httpx2
import pytest

from services.analytics.config import Settings
from services.analytics.services import crypto

SECRET = {"password": "hunter2"}


@pytest.fixture
def unconfigured(monkeypatch, tmp_path):
    """Settings of a fresh install: no .env, no STRATIFIO_* variable."""
    for key in [k for k in os.environ if k.startswith("STRATIFIO_")]:
        monkeypatch.delenv(key)
    monkeypatch.chdir(tmp_path)
    settings = Settings(data_dir=tmp_path / "data")
    monkeypatch.setattr(crypto, "settings", settings)
    return settings


def test_everything_lives_in_the_data_directory(unconfigured):
    database = unconfigured.data_dir / "dbs" / "stratifio_product.db"
    assert unconfigured.product_db_url == f"sqlite+aiosqlite:///{database}"


def test_only_this_computer_can_connect_by_default(unconfigured):
    assert unconfigured.host == "127.0.0.1"


def test_a_generated_key_survives_a_restart(unconfigured, monkeypatch):
    token = crypto.encrypt_credentials(SECRET)

    restarted = Settings(data_dir=unconfigured.data_dir)
    monkeypatch.setattr(crypto, "settings", restarted)

    assert crypto.decrypt_credentials(token) == SECRET


def test_a_generated_key_is_private(unconfigured):
    crypto.encrypt_credentials(SECRET)
    key_file = unconfigured.data_dir / "encryption.key"
    assert stat.S_IMODE(key_file.stat().st_mode) == 0o600


def test_a_shared_database_needs_an_explicit_key(unconfigured):
    """A key made up by one server could not be read by the next one."""
    unconfigured.product_db_url = "postgresql+asyncpg://db/app"
    with pytest.raises(RuntimeError, match="STRATIFIO_ENCRYPTION_KEY"):
        crypto.encrypt_credentials(SECRET)


def test_a_short_key_is_refused(unconfigured):
    unconfigured.encryption_key = "too-short"
    with pytest.raises(RuntimeError, match="32"):
        crypto.encrypt_credentials(SECRET)


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(url: str, process: subprocess.Popen) -> httpx2.Response:
    for _ in range(150):
        assert process.poll() is None, "the server stopped"
        try:
            return httpx2.get(url)
        except httpx2.TransportError:
            time.sleep(0.2)
    raise TimeoutError(url)


def test_the_server_starts_with_no_configuration(tmp_path):
    port = free_port()
    env = {k: v for k, v in os.environ.items() if not k.startswith("STRATIFIO_")}
    env |= {
        "PYTHONPATH": os.getcwd(),
        "STRATIFIO_PORT": str(port),
        "STRATIFIO_SAMPLE_DATA": "false",
        "STRATIFIO_VERSION": "v1.2.3",
    }
    command = [sys.executable, "-m", "services.analytics"]
    process = subprocess.Popen(command, cwd=tmp_path, env=env)
    try:
        response = wait_for(f"http://127.0.0.1:{port}/api/health", process)
        connections = httpx2.get(f"http://127.0.0.1:{port}/api/connections")
    finally:
        process.terminate()
        process.wait(timeout=10)
    assert response.json() == {"status": "ok", "version": "v1.2.3"}
    assert connections.json() == []

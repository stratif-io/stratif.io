import os
import subprocess
import sys

from services.analytics.config import Settings


def test_settings_by_default():
    assert Settings(encryption_key="").model_dump(mode="json") == {
        "host": "127.0.0.1",
        "port": 8000,
        "cors_origins": "http://localhost:5173",
        "version": "dev",
        "data_dir": "data",
        "product_db_url": "sqlite+aiosqlite:///data/dbs/stratifio_product.db",
        "encryption_key": "",
        "sample_data": True,
        "api_key": "",
        "auth_enabled": False,
        "debug": False,
        "log_level": "INFO",
        "log_sql": False,
        "log_format": "json",
    }


def test_tests_ignore_the_settings_of_this_computer(tmp_path):
    (tmp_path / ".env").write_text("STRATIFIO_PORT=1\n")
    test = f"{__file__}::{test_settings_by_default.__name__}"
    subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", test],
        cwd=tmp_path,
        env=os.environ | {"STRATIFIO_AUTH_ENABLED": "true"},
        check=True,
    )

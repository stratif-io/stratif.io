"""Every test starts from the default settings, on every computer."""

import os

# `bun run` puts the .env of the computer in the environment, and the app also
# reads that file itself.
for name in [name for name in os.environ if name.startswith(("STRATIFIO_", "SEED_"))]:
    del os.environ[name]
os.environ["STRATIFIO_ENCRYPTION_KEY"] = "a-key-used-only-by-the-tests-32-chars"
# Nor does a test ever have the Google account of the computer.
os.environ.pop("GOOGLE_APPLICATION_CREDENTIALS", None)
os.environ |= {"CLOUDSDK_CONFIG": os.devnull, "NO_GCE_CHECK": "true"}

from services.analytics.config import Settings, settings  # noqa: E402

Settings.model_config["env_file"] = None
settings.__init__()


def pytest_addoption(parser):
    parser.addoption(
        "--generate-golden",
        action="store_true",
        default=False,
        help="Write API responses to golden files instead of asserting (DuckDB only).",
    )

"""Settings, read from STRATIFIO_* environment variables or a .env file."""

from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    model_config = {
        "env_prefix": "STRATIFIO_",
        "extra": "ignore",
        "env_file": ".env",
        "env_file_encoding": "utf-8",
    }

    # Server. Listen on 0.0.0.0 only behind something that authenticates users.
    host: str = "127.0.0.1"
    port: int = 8000
    cors_origins: str = "http://localhost:5173"
    version: str = "dev"  # set by the release: the git tag

    # Everything stratif.io writes: product database, generated key, sample.
    data_dir: Path = Path("data")

    # Product database (connections, saved settings). Empty: SQLite in data_dir.
    # Shared: postgresql+asyncpg://user:pass@host/db
    product_db_url: str = ""

    # Encrypts stored warehouse credentials. Empty: generated once in data_dir.
    encryption_key: str = ""

    # Offer a sample dataset on the very first start.
    sample_data: bool = True

    api_key: str = ""
    auth_enabled: bool = False

    debug: bool = False
    log_level: str = "INFO"
    log_sql: bool = False
    log_format: str = "json"

    @model_validator(mode="after")
    def _default_product_db(self) -> "Settings":
        if not self.product_db_url:
            database = self.data_dir / "dbs" / "stratifio_product.db"
            self.product_db_url = f"sqlite+aiosqlite:///{database}"
        return self

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()

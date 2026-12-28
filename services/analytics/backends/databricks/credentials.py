from typing import Self

from pydantic import field_validator, model_validator

from services.analytics.backends._utils import host_of
from services.analytics.backends.base import Credentials


class DatabricksCredentials(Credentials):
    """An access token, or the secret of a service principal."""

    host: str
    http_path: str
    token: str | None = None
    client_id: str | None = None
    client_secret: str | None = None
    catalog: str | None = None
    schema_name: str | None = None
    staging_volume: str | None = None

    model_config = {"extra": "ignore"}

    @model_validator(mode="before")
    @classmethod
    def _normalise_schema_key(cls, data: dict) -> dict:
        """Accept "schema" as an alias for "schema_name"."""
        if isinstance(data, dict) and "schema" in data and "schema_name" not in data:
            data = {**data, "schema_name": data["schema"]}
        return data

    @field_validator("host")
    @classmethod
    def _host_of(cls, address: str) -> str:
        return host_of(address)

    @model_validator(mode="after")
    def _can_sign_in(self) -> Self:
        if not (self.token or (self.client_id and self.client_secret)):
            raise ValueError("a token, or a client ID and its secret, is needed")
        return self

import re
from typing import Self

from pydantic import ConfigDict, Field, field_validator, model_validator

from services.analytics.backends._utils import host_of
from services.analytics.backends.base import Credentials


class SnowflakeCredentials(Credentials):
    """A password, which can be a programmatic access token, or a private key."""

    model_config = ConfigDict(populate_by_name=True)

    account: str  # e.g. "myorg-account123"
    user: str
    password: str | None = None
    private_key: str | None = None
    private_key_passphrase: str | None = None
    warehouse: str
    database: str
    schema_: str = Field(alias="schema")
    role: str | None = None
    host: str | None = None
    port: int | None = None
    protocol: str | None = None

    @field_validator("account")
    @classmethod
    def _account_of(cls, address: str) -> str:
        """It is in the address of the account, and in the one of its web pages."""
        if pages := re.search(r"//app\.snowflake\.com/(\w+)/(\w+)", address):
            return "-".join(pages.groups())
        return host_of(address).removesuffix(".snowflakecomputing.com")

    @model_validator(mode="after")
    def _can_sign_in(self) -> Self:
        if not (self.password or self.private_key):
            raise ValueError("a password, an access token or a private key is needed")
        return self

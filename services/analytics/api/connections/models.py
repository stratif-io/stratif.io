"""Pydantic models for the Connections API."""

import uuid
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, field_validator

from services.analytics.backends.base import PATH

DbType = Literal[
    "duckdb",
    "databricks",
    "postgresql",
    "mysql",
    "sqlite",
    "clickhouse",
    "snowflake",
    "bigquery",
]


class _Described(BaseModel):
    """The line under a field says what it is, in the reference of the API too."""

    model_config = ConfigDict(use_attribute_docstrings=True)


class CustomProperty(_Described):
    model_config = ConfigDict(extra="ignore")

    id: str | None = None
    """Made by the server when there is none. The filters name it."""
    name: str
    """What the questions call it: `country`."""
    path: str
    """Where it is: a column, or a path inside a JSON, `properties.country`."""
    type: Literal["string", "number", "boolean", "timestamp"]
    """What it holds."""
    category: str | None = None
    """What it is about: `geography`, `device`, `marketing`…"""

    @field_validator("id")
    @classmethod
    def validate_id(cls, v: str | None) -> str | None:
        if v is None:
            return None
        try:
            uuid.UUID(v)
        except ValueError:
            raise ValueError("id must be a valid UUID") from None
        return v

    @field_validator("path")
    @classmethod
    def validate_path(cls, v: str) -> str:
        if not PATH.match(v):
            raise ValueError(f"path must match {PATH.pattern}")
        return v


class ConnectionCreate(_Described):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "name": "Shop",
                    "db_type": "postgresql",
                    "credentials": {
                        "host": "db.example.com",
                        "database": "shop",
                        "user": "reader",
                        "password": "…",
                    },
                }
            ]
        }
    )

    name: str
    """What the interface calls it."""
    db_type: DbType
    """The database. `mysql` is for MariaDB too."""
    credentials: dict[str, Any]
    """What opens it. When something is missing, the error names it."""


class ConnectionUpdate(_Described):
    model_config = ConfigDict(json_schema_extra={"examples": [{"name": "The shop"}]})

    name: str | None = None
    """Its new name."""
    credentials: dict[str, Any] | None = None
    """Only those that change. `null` takes one away."""


class ConnectionResponse(_Described):
    id: str
    """The `connection_id` of the questions."""
    name: str
    """What the interface calls it."""
    db_type: str
    """The database."""
    created_at: str
    """When it was made."""
    updated_at: str
    """When it last changed."""


class SchemaConfigBody(_Described):
    user_id_field: str = "user_id"
    """The column that says who."""
    timestamp_field: str = "timestamp"
    """The column that says when."""
    event_name_field: str = "event_name"
    """The column that says what."""
    events_table: str = "events"
    """The table that has the events."""
    events_query: str = ""
    """A query that gives them, read instead of the table when there is one."""
    answers: dict[str, Any] = {}
    """What was answered to the search of the events, to ask it again."""
    custom_properties: list[CustomProperty] = []
    """What else is known of an event: a country, a price…"""
    session_timeout_minutes: int = 30
    """A visit ends when nothing is done for this many minutes."""
    resurrection_window_days: int = 30
    """After this many days without coming, somebody is gone."""
    power_user_threshold_days: int = 4
    """People who come on this many days of a period are power users."""
    query_timeout_seconds: int = 10
    """How many seconds the interface waits for a number."""
    max_concurrent_queries: int = 5
    """How many questions the interface asks at once."""
    email_field: str | None = None
    """The column of their email."""
    first_name_field: str | None = None
    """The column of their first name."""
    last_name_field: str | None = None
    """The column of their last name."""
    date_of_birth_field: str | None = None
    """The column of their date of birth."""
    phone_field: str | None = None
    """The column of their phone number."""

    @field_validator("events_query")
    @classmethod
    def without_its_end(cls, query: str) -> str:
        """It goes between parentheses, where no semicolon can end it."""
        return query.strip().rstrip(";").rstrip()


class SchemaConfigResponse(SchemaConfigBody):
    id: str
    """Its own id."""
    connection_id: str
    """The connection that it is about."""
    updated_at: str
    """When it last changed."""


class FilterField(_Described):
    model_config = ConfigDict(extra="ignore")

    ref: str = ""
    """The id of a property of the setup, or `$email_field` and the like."""
    field: str = ""
    """The path of a property, in the setups of the first versions."""
    label: str
    """What the interface calls it."""
    icon: str = "filter"
    """Not used any more."""


class FilterConfigBody(_Described):
    filter_fields: list[FilterField] = []
    """The properties that every question offers, in this order."""


class FilterConfigResponse(FilterConfigBody):
    id: str
    """Its own id."""
    connection_id: str
    """The connection that it is about."""
    updated_at: str
    """When it last changed."""

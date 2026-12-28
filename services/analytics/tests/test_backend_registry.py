"""Tests for backend registry."""

import pytest
from pydantic import ValidationError

from services.analytics.backends import get_backend


def test_snowflake_registered():
    backend = get_backend("snowflake")
    assert backend.dialect_name == "snowflake"


def test_clickhouse_registered():
    backend = get_backend("clickhouse")
    assert backend.dialect_name == "clickhouse"


def test_mysql_registered():
    backend = get_backend("mysql")
    assert backend.dialect_name == "mysql"


def test_bigquery_registered():
    backend = get_backend("bigquery")
    assert backend.dialect_name == "bigquery"


def test_unknown_raises():
    with pytest.raises(ValueError, match="Unsupported db_type"):
        get_backend("oracle")


@pytest.mark.parametrize(
    "engine, secret",
    [
        ("postgresql", "password"),
        ("mysql", "password"),
        ("clickhouse", "password"),
        ("snowflake", "password"),
        ("databricks", "token"),
        ("bigquery", "service_account_key"),
    ],
)
def test_the_error_of_an_incomplete_connection_hides_its_secret(engine, secret):
    with pytest.raises(ValidationError) as error:
        get_backend(engine).parse_credentials({secret: "hunter2"})

    assert "hunter2" not in str(error.value)

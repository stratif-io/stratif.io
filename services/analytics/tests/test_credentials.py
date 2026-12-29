"""What is said when something is missing to reach a warehouse."""

import pytest
from fastapi import HTTPException

from services.analytics.backends import get_backend
from services.analytics.services.credentials import read_credentials


def said_of(engine: str, credentials: dict) -> str:
    with pytest.raises(HTTPException) as refused:
        read_credentials(get_backend(engine), credentials)
    assert refused.value.status_code == 400
    return refused.value.detail


@pytest.mark.parametrize(
    ("engine", "credentials", "said"),
    [
        (
            "postgresql",
            {"host": "db.example.com", "password": "hunter2"},
            "The credentials are incomplete: database, user",
        ),
        ("sqlite", {"path": "/a.db"}, "The credentials are incomplete: file_path"),
        (
            "duckdb",
            {},
            "The credentials are incomplete: "
            "DuckDB connection requires file_path or s3_path",
        ),
        (
            "mysql",
            {"host": "h", "database": "d", "user": "u", "password": "p", "port": "x"},
            "The credentials are not right: port: Input should be a valid integer, "
            "unable to parse string as an integer",
        ),
    ],
)
def test_it_says_what_is_missing_or_wrong(engine, credentials, said):
    assert said_of(engine, credentials) == said


def test_it_never_repeats_what_was_typed():
    typed = {"project": "hunter2 hunter2", "service_account_key": "hunter2"}
    assert "hunter2" not in said_of("bigquery", typed)


def test_the_right_ones_are_read():
    read = read_credentials(get_backend("sqlite"), {"file_path": "/a.db"})
    assert read.model_dump() == {"file_path": "/a.db"}

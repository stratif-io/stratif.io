"""What would mislead people in their own data, said before they save the setup."""

import pytest

USERS = ", ".join(
    [f"({n}, '2026-01-04 03:12:00')" for n in range(1, 13)]
    + [f"({n}, '2026-02-{n} 10:00:00')" for n in range(13, 21)]
)
DATABASE = f"""
    CREATE TABLE users (id INTEGER, created_at TIMESTAMP) {{end}};
    CREATE TABLE logins (user_id INTEGER, logged_at TIMESTAMP) {{end}};
    INSERT INTO users VALUES {USERS};
    INSERT INTO logins VALUES
        (1, '2026-03-01 10:00:00'), (2, '2099-01-01 00:00:00'), (99, '2026-03-02 10:00:00')
"""


@pytest.fixture(scope="module")
def misleading(filled, engine) -> str:
    end = "ENGINE = Memory" if engine == "clickhouse" else ""
    return filled(engine, DATABASE.format(end=end))


def test_what_would_mislead_is_said(api, misleading):
    found = api.post(f"/api/connections/{misleading}/discover", json={}).json()
    assert found["notes"] == [
        "1 row leads to nobody, and is left out.",
        "12 people out of 20 start at the same second, on 2026-01-04. "
        "This looks like an import: they were probably there before.",
        "The last action is on 2099-01-01: some dates are in the future.",
    ]

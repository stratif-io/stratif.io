"""The ways to sign in to Snowflake and to Databricks, and what is said of a mistake.

On their imitations only: an account of connections.yaml signs in in its own way, for
every other test.
"""

import logging
import threading
import time

import fakesnow
import pytest
import snowflake.connector
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import (
    BestAvailableEncryption,
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
)
from databricks import sql as dbsql
from pydantic import ValidationError

from services.analytics.api.connections import crud
from services.analytics.backends import get_backend
from services.analytics.tests.engines import databricks_stub, snowflake_stub

on_snowflake = pytest.mark.xdist_group("snowflake")
on_databricks = pytest.mark.xdist_group("databricks")

PASSPHRASE = "a passphrase"


def sign_in(engine: str, credentials: dict) -> None:
    """What the test of a connection does."""
    backend = get_backend(engine)
    conn = backend.open(backend.parse_credentials(credentials))
    assert backend.execute(conn, "SELECT 1", None) == [(1,)]
    conn.close()


def refusal(engine: str, credentials: dict) -> str:
    """What a page repeats, when it cannot sign in."""
    with pytest.raises(Exception) as refused:
        sign_in(engine, credentials)
    assert get_backend(engine).is_connection_error(refused.value)
    return str(refused.value)


def written(key: rsa.RSAPrivateKey, passphrase: str = "") -> str:
    """A private key, as openssl writes it in a file."""
    secret = passphrase.encode()
    lock = BestAvailableEncryption(secret) if secret else NoEncryption()
    return key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, lock).decode()


# ── Snowflake ────────────────────────────────────────────────────────────────


@pytest.fixture
def key(snowflake_account) -> rsa.RSAPrivateKey:
    return snowflake_account.key


@pytest.fixture
def nobody(snowflake_account) -> dict:
    """The credentials of Snowflake, without a way to sign in."""
    known = snowflake_account.credentials
    return {name: known[name] for name in known if name != "password"}


@on_snowflake
@pytest.mark.usefixtures("snowflake_account")
def test_the_imitation_of_the_seeder_keeps_its_own_rules():
    """Its test can run in the same process, after ours."""
    with fakesnow.patch(), snowflake.connector.connect(database="DB") as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT 1")
        assert cursor.fetchall() == [(1,)]


@on_snowflake
@pytest.mark.parametrize("secret", [snowflake_stub.PASSWORD, snowflake_stub.TOKEN])
def test_snowflake_takes_a_password_or_a_token(nobody, secret):
    sign_in("snowflake", {**nobody, "password": secret})


@on_snowflake
@pytest.mark.parametrize("line", ["\n", "\r\n", " ", ""])
def test_snowflake_takes_a_key_however_it_is_pasted(nobody, key, line):
    """A field of one line loses the ends of the lines."""
    pasted = written(key).replace("\n", line)
    sign_in("snowflake", {**nobody, "private_key": pasted})


@on_snowflake
def test_snowflake_takes_a_key_that_has_a_passphrase(nobody, key):
    locked = {**nobody, "private_key": written(key, PASSPHRASE)}
    sign_in("snowflake", {**locked, "private_key_passphrase": PASSPHRASE})
    assert "private key" in refusal("snowflake", locked)
    wrong = {**locked, "private_key_passphrase": "another"}
    assert "private key" in refusal("snowflake", wrong)


@on_snowflake
def test_snowflake_needs_a_way_to_sign_in(nobody):
    with pytest.raises(ValidationError):
        get_backend("snowflake").parse_credentials(nobody)


@on_snowflake
def test_snowflake_refuses_a_stranger(nobody, key):
    """The page says so, even on the day when a token expires."""
    wrong = {**nobody, "password": "another"}
    assert "Incorrect username or password" in refusal("snowflake", wrong)
    another = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    wrong = {**nobody, "private_key": written(another)}
    assert "JWT token is invalid" in refusal("snowflake", wrong)


@on_snowflake
def test_what_is_not_a_key_is_never_repeated(nobody, key):
    public = key.public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    )
    for pasted in (public.decode(), written(key)[:200], "a password by mistake"):
        said = refusal("snowflake", {**nobody, "private_key": pasted})
        assert "private key" in said
        assert pasted[-20:] not in said


@on_snowflake
@pytest.mark.parametrize("name", ["warehouse", "database", "schema"])
def test_snowflake_says_at_once_that_a_name_is_wrong(snowflake_account, name):
    """Without that, the test would succeed and the pages would not."""
    wrong = {**snowflake_account.credentials, name: "NOWHERE"}
    assert f"requested {name} does not exist" in refusal("snowflake", wrong)


@on_snowflake
def test_the_address_of_snowflake_is_an_account_too(snowflake_account):
    backend = get_backend("snowflake")
    for account in (
        "myorg-account123",
        "https://myorg-account123.snowflakecomputing.com/",
        " myorg-account123.snowflakecomputing.com",
        "https://app.snowflake.com/myorg/account123/#/homepage",
    ):
        credentials = {**snowflake_account.credentials, "account": account}
        understood = backend.parse_credentials(credentials).model_dump()
        assert understood["account"] == "myorg-account123"


@on_snowflake
def test_the_secrets_of_snowflake_are_not_in_the_log(nobody, key, caplog):
    caplog.set_level(logging.DEBUG)
    locked = {
        **nobody,
        "private_key": written(key, PASSPHRASE),
        "private_key_passphrase": PASSPHRASE,
    }
    sign_in("snowflake", locked)
    sign_in("snowflake", {**nobody, "password": snowflake_stub.TOKEN})
    refusal("snowflake", {**locked, "private_key_passphrase": "another passphrase"})
    refusal("snowflake", {**nobody, "password": "another password"})
    assert "snowflake" in caplog.text
    body = locked["private_key"].splitlines()[1]
    for secret in (PASSPHRASE, body, snowflake_stub.TOKEN, "another password"):
        assert secret not in caplog.text


@on_snowflake
def test_a_key_takes_the_place_of_a_password(api, snowflake_account, key):
    """It is kept, and never given back."""
    body = {"name": "key", "db_type": "snowflake"}
    credentials = {"credentials": snowflake_account.credentials}
    created = api.post("/api/connections/", json={**body, **credentials})
    url = f"/api/connections/{created.json()['id']}"
    change = {
        "password": None,
        "private_key": written(key, PASSPHRASE),
        "private_key_passphrase": PASSPHRASE,
    }
    assert api.patch(url, json={"credentials": change}).status_code == 200
    assert api.post(f"{url}/test").json() == {"ok": True, "db_type": "snowflake"}
    shown = api.get(f"{url}/credentials").json()["fields"]
    assert shown["private_key"] is None
    assert shown["private_key_passphrase"] is None
    assert "password" not in shown
    api.delete(url)


# ── Databricks ───────────────────────────────────────────────────────────────


@pytest.fixture
def workspace(databricks_workspace) -> dict:
    """The credentials of Databricks, without a way to sign in."""
    known = databricks_workspace.credentials
    return {name: known[name] for name in known if name != "token"}


@on_databricks
def test_databricks_takes_a_token(workspace):
    sign_in("databricks", {**workspace, "token": databricks_stub.TOKEN})
    said = refusal("databricks", {**workspace, "token": "another"})
    assert "Invalid access token" in said


@on_databricks
def test_databricks_takes_a_service_principal(workspace):
    program = {**workspace, "client_id": databricks_stub.CLIENT_ID}
    sign_in("databricks", {**program, "client_secret": databricks_stub.CLIENT_SECRET})
    said = refusal("databricks", {**program, "client_secret": "another"})
    assert "Client authentication failed" in said
    assert "another" not in said


@on_databricks
@pytest.mark.parametrize("given", [{}, {"client_id": "a"}, {"client_secret": "b"}])
def test_databricks_needs_a_way_to_sign_in(workspace, given):
    with pytest.raises(ValidationError):
        get_backend("databricks").parse_credentials({**workspace, **given})


@on_databricks
def test_the_address_of_databricks_is_its_host_too(workspace):
    for host in (f"https://{databricks_stub.HOST}/?o=123", f" {databricks_stub.HOST}"):
        sign_in(
            "databricks", {**workspace, "host": host, "token": databricks_stub.TOKEN}
        )


@on_databricks
def test_databricks_says_at_once_that_a_host_is_wrong(workspace):
    """Its driver would look for it for 15 minutes."""
    began = time.monotonic()
    wrong = {**workspace, "host": "dbc-1234.cloud.databricks.invalid"}
    said = refusal("databricks", {**wrong, "token": databricks_stub.TOKEN})
    assert "No answer from dbc-1234.cloud.databricks.invalid" in said
    program = {"client_id": databricks_stub.CLIENT_ID, "client_secret": "a secret"}
    assert "No answer from" in refusal("databricks", {**wrong, **program})
    assert time.monotonic() - began < 20


@on_databricks
def test_a_catalog_left_empty_is_the_usual_one(workspace):
    """As in connections.yaml.example."""
    known = {**workspace, "token": databricks_stub.TOKEN}
    sign_in("databricks", {**known, "catalog": "", "schema": "default"})
    sign_in("databricks", {**known, "catalog": "workspace", "schema": ""})


@on_databricks
def test_a_session_that_databricks_forgot_is_a_lost_connection(databricks_workspace):
    """The page opens another one, instead of an error."""
    backend = get_backend("databricks")
    known = backend.parse_credentials(databricks_workspace.credentials)
    conn = backend.open(known)
    databricks_workspace.forget(conn.get_session_id())
    with pytest.raises(Exception) as lost:
        backend.execute(conn, "SELECT 1", None)
    assert backend.is_connection_error(lost.value)


@on_databricks
def test_a_warehouse_that_was_asleep_needs_time(api, databricks_workspace, monkeypatch):
    """Two of the three kinds of warehouse take about four minutes.

    https://docs.databricks.com/aws/en/compute/sql-warehouse/warehouse-types
    """
    awake = threading.Event()
    monkeypatch.setattr(dbsql, "connect", lambda **_: awake.wait())
    monkeypatch.setitem(crud.TEST_SECONDS, "databricks", 0.2)
    body = {"db_type": "databricks", "credentials": databricks_workspace.credentials}
    created = api.post("/api/connections/", json={"name": "asleep", **body})
    url = f"/api/connections/{created.json()['id']}"
    tested = api.post(f"{url}/test")
    awake.set()
    assert tested.status_code == 408
    assert "test it again in a few minutes" in tested.json()["detail"]
    api.delete(url)

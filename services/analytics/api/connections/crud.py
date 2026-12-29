"""CRUD endpoints for the Connections API."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, TypedDict

import anyio.to_thread
from fastapi import Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload
from starlette.concurrency import run_in_threadpool

from services.analytics.api.described import DescribedRouter, described
from services.analytics.api.events_db import PROPERTY
from services.analytics.backends import get_backend
from services.analytics.backends.deps import BackendRegistryDep
from services.analytics.core.rate_limit import limiter
from services.analytics.product_db.deps import DBSession
from services.analytics.product_db.models import (
    Connection,
    ConnectionCustomProperty,
    ConnectionFilterConfig,
    ConnectionFilterField,
    ConnectionSchemaConfig,
)
from services.analytics.services import query_cache
from services.analytics.services.analytics_db import (
    AnalyticsDatabase,
    open_analytics_db,
)
from services.analytics.services.credentials import read_credentials
from services.analytics.services.crypto import decrypt_credentials, encrypt_credentials
from services.analytics.services.pool import _pool_forget

from .models import (
    ConnectionCreate,
    ConnectionResponse,
    ConnectionUpdate,
    FilterConfigBody,
    FilterConfigResponse,
    SchemaConfigBody,
    SchemaConfigResponse,
)
from .warehouse import ConnectionId, WarehouseDep

router = DescribedRouter()

# The driver of Snowflake is slow to load the first time. A warehouse of Databricks that
# was asleep needs a few seconds to answer, or minutes.
TEST_SECONDS = {"snowflake": 30, "databricks": 90}
ASLEEP = {
    "databricks": ". A warehouse that was asleep may still be starting: "
    "test it again in a few minutes."
}

# A credential with one of these words in its name never goes back to the browser.
SECRETS = ("password", "token", "secret", "key")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _fmt(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


async def _get_connection_or_404(conn_id: ConnectionId, session) -> Connection:
    conn = await session.get(Connection, conn_id)
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found")
    return conn


# ---------------------------------------------------------------------------
# Connection CRUD
# ---------------------------------------------------------------------------


@router.get("/", response_model=list[ConnectionResponse], summary="The connections")
async def list_connections(session: DBSession):
    """The databases that it can ask, the newest first. Their `id` is in every question."""
    result = await session.execute(
        select(Connection).order_by(Connection.created_at.desc())
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "db_type": c.db_type,
            "created_at": _fmt(c.created_at),
            "updated_at": _fmt(c.updated_at),
        }
        for c in result.scalars().all()
    ]


@router.post(
    "/",
    response_model=ConnectionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a connection",
)
async def create_connection(body: ConnectionCreate, session: DBSession):
    """A database to ask. Its credentials are encrypted, and no answer has its password.

    Then `/discover` finds its events, and `/schema` saves where they are. In
    `credentials`, each `db_type` needs:

    - `duckdb`: a `file_path`, or an `s3_path`.
    - `sqlite`: a `file_path`.
    - `postgresql`, `mysql` or `clickhouse`: a `host`, a `database`, a `user` and a
      `password`, with a `port` when it is not the usual one.
    - `snowflake`: an `account`, a `warehouse`, a `database`, a `schema`, a `user`, and a
      `password` or a `private_key`.
    - `databricks`: a `host`, an `http_path`, and a `token`, or a `client_id` with its
      `client_secret`.
    - `bigquery`: a `project`, a `dataset`, and the `service_account_key`, which is a JSON
      in a text. Without it, the server has the account of its machine.
    """
    read_credentials(get_backend(body.db_type), body.credentials)
    now = _now()
    encrypted = encrypt_credentials(body.credentials)
    conn = Connection(
        id=str(uuid.uuid4()),
        name=body.name,
        db_type=body.db_type,
        credentials_encrypted=encrypted,
        created_at=now,
        updated_at=now,
    )
    session.add(conn)
    await session.commit()
    return {
        "id": conn.id,
        "name": conn.name,
        "db_type": conn.db_type,
        "created_at": _fmt(conn.created_at),
        "updated_at": _fmt(conn.updated_at),
    }


@router.get("/{conn_id}", response_model=ConnectionResponse, summary="A connection")
async def get_connection(conn_id: ConnectionId, session: DBSession):
    """Its name and its database."""
    conn = await _get_connection_or_404(conn_id, session)
    return {
        "id": conn.id,
        "name": conn.name,
        "db_type": conn.db_type,
        "created_at": _fmt(conn.created_at),
        "updated_at": _fmt(conn.updated_at),
    }


@router.patch(
    "/{conn_id}", response_model=ConnectionResponse, summary="Change a connection"
)
async def update_connection(
    conn_id: ConnectionId, body: ConnectionUpdate, session: DBSession
):
    """Its name, or what opens it."""
    conn = await _get_connection_or_404(conn_id, session)
    if body.name is not None:
        conn.name = body.name
    if body.credentials is not None:
        existing = decrypt_credentials(conn.credentials_encrypted)
        merged = {**existing, **body.credentials}
        # ``null`` takes one away: a password, when a key takes its place.
        kept = {name: value for name, value in merged.items() if value is not None}
        conn.credentials_encrypted = encrypt_credentials(kept)
    conn.updated_at = _now()
    await session.commit()
    await run_in_threadpool(_forget, conn_id)
    return {
        "id": conn.id,
        "name": conn.name,
        "db_type": conn.db_type,
        "created_at": _fmt(conn.created_at),
        "updated_at": _fmt(conn.updated_at),
    }


def _forget(conn_id: str) -> None:
    """What is open or cached for this connection is out of date."""
    _pool_forget(conn_id)
    query_cache.invalidate(conn_id)


@router.delete(
    "/{conn_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a connection",
)
async def delete_connection(conn_id: ConnectionId, session: DBSession):
    """With its setup. Nothing changes in its database."""
    conn = await _get_connection_or_404(conn_id, session)
    await session.delete(conn)
    await session.commit()
    await run_in_threadpool(_forget, conn_id)


@described
class Tested(TypedDict):
    ok: Literal[True]
    """The database answers. When it does not, the answer is an error that says why."""
    db_type: str
    """The database."""


@router.post("/{conn_id}/test", summary="Test a connection")
@limiter.limit("10/minute")
async def test_connection(
    request: Request, response: Response, warehouse: WarehouseDep
) -> Tested:
    """Whether its database answers. Ten times a minute at most.

    When it does not, it is 400 with what the database said, or 408 after some seconds.
    """
    seconds = TEST_SECONDS.get(warehouse.db_type, 10)
    # Where every query is paid for, an engine has another way to know.
    hello = getattr(warehouse.backend, "say_hello", None)

    def say_hello() -> None:
        with warehouse.connect_alone() as conn:
            if hello:
                hello(conn)
            else:
                warehouse.backend.execute(conn, "SELECT 1", None)

    try:
        with anyio.fail_after(seconds):
            await anyio.to_thread.run_sync(say_hello, abandon_on_cancel=True)
        return {"ok": True, "db_type": warehouse.db_type}
    except TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_408_REQUEST_TIMEOUT,
            detail=f"Connection timed out after {seconds} seconds"
            + ASLEEP.get(warehouse.db_type, ""),
        ) from None
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc


# ---------------------------------------------------------------------------
# Schema config
# ---------------------------------------------------------------------------


@router.get(
    "/{conn_id}/schema",
    response_model=SchemaConfigResponse | None,
    summary="The setup of a connection",
)
async def get_schema_config(conn_id: ConnectionId, session: DBSession):
    """Where its events are, and what is known of them. `null` when nobody said it yet."""
    await _get_connection_or_404(conn_id, session)
    result = await session.execute(
        select(ConnectionSchemaConfig)
        .options(selectinload(ConnectionSchemaConfig.custom_properties))
        .where(ConnectionSchemaConfig.connection_id == conn_id)
    )
    config = result.scalar_one_or_none()
    if not config:
        return None
    return _schema_config_response(config)


@router.put(
    "/{conn_id}/schema", response_model=SchemaConfigResponse, summary="Save the setup"
)
async def upsert_schema_config(
    conn_id: ConnectionId, body: SchemaConfigBody, session: DBSession
):
    """The `settings` that `/discover` gives, as they are or changed."""
    await _get_connection_or_404(conn_id, session)

    result = await session.execute(
        select(ConnectionSchemaConfig).where(
            ConnectionSchemaConfig.connection_id == conn_id
        )
    )
    config = result.scalar_one_or_none()
    now = _now()

    if config is None:
        config = ConnectionSchemaConfig(id=str(uuid.uuid4()), connection_id=conn_id)
        session.add(config)

    config.user_id_field = body.user_id_field
    config.timestamp_field = body.timestamp_field
    config.event_name_field = body.event_name_field
    config.events_table = body.events_table
    config.events_query = body.events_query
    config.answers = body.answers
    config.session_timeout_minutes = body.session_timeout_minutes
    config.resurrection_window_days = body.resurrection_window_days
    config.power_user_threshold_days = body.power_user_threshold_days
    config.query_timeout_seconds = body.query_timeout_seconds
    config.max_concurrent_queries = body.max_concurrent_queries
    config.email_field = body.email_field
    config.first_name_field = body.first_name_field
    config.last_name_field = body.last_name_field
    config.date_of_birth_field = body.date_of_birth_field
    config.phone_field = body.phone_field
    config.updated_at = now

    await session.flush()

    await session.execute(
        delete(ConnectionCustomProperty).where(
            ConnectionCustomProperty.schema_config_id == config.id
        )
    )
    saved_props = []
    for i, prop in enumerate(body.custom_properties):
        prop_id = prop.id if prop.id else str(uuid.uuid4())
        saved_props.append(prop_id)
        session.add(
            ConnectionCustomProperty(
                id=prop_id,
                schema_config_id=config.id,
                name=prop.name,
                path=prop.path,
                type=prop.type,
                category=prop.category,
                sort_order=i,
            )
        )

    await session.commit()
    query_cache.invalidate(conn_id)

    return {
        **body.model_dump(exclude={"custom_properties"}),
        "id": config.id,
        "connection_id": config.connection_id,
        "updated_at": _fmt(config.updated_at),
        "custom_properties": [
            {
                "id": prop_id,
                "name": prop.name,
                "path": prop.path,
                "type": prop.type,
                "category": prop.category,
            }
            for prop_id, prop in zip(saved_props, body.custom_properties, strict=True)
        ],
    }


# ---------------------------------------------------------------------------
# Filter config
# ---------------------------------------------------------------------------


@router.get(
    "/{conn_id}/filters",
    response_model=FilterConfigResponse | None,
    summary="The filters",
)
async def get_filter_config(conn_id: ConnectionId, session: DBSession):
    """The properties that every question of the interface offers."""
    await _get_connection_or_404(conn_id, session)
    result = await session.execute(
        select(ConnectionFilterConfig)
        .options(selectinload(ConnectionFilterConfig.filter_fields))
        .where(ConnectionFilterConfig.connection_id == conn_id)
    )
    config = result.scalar_one_or_none()
    if not config:
        return None
    return {
        "id": config.id,
        "connection_id": config.connection_id,
        "filter_fields": [
            {"ref": f.ref, "field": f.field, "label": f.label, "icon": f.icon}
            for f in sorted(config.filter_fields, key=lambda x: x.sort_order)
        ],
        "updated_at": _fmt(config.updated_at),
    }


@router.put(
    "/{conn_id}/filters",
    response_model=FilterConfigResponse,
    summary="Save the filters",
)
async def upsert_filter_config(
    conn_id: ConnectionId, body: FilterConfigBody, session: DBSession
):
    """The `filters` that `/discover` gives, as they are or changed."""
    await _get_connection_or_404(conn_id, session)

    result = await session.execute(
        select(ConnectionFilterConfig).where(
            ConnectionFilterConfig.connection_id == conn_id
        )
    )
    config = result.scalar_one_or_none()
    now = _now()

    if config is None:
        config = ConnectionFilterConfig(id=str(uuid.uuid4()), connection_id=conn_id)
        session.add(config)

    config.updated_at = now

    await session.flush()

    await session.execute(
        delete(ConnectionFilterField).where(
            ConnectionFilterField.filter_config_id == config.id
        )
    )
    for i, field in enumerate(body.filter_fields):
        session.add(
            ConnectionFilterField(
                id=str(uuid.uuid4()),
                filter_config_id=config.id,
                field=field.field,
                ref=field.ref,
                label=field.label,
                icon=field.icon,
                sort_order=i,
            )
        )

    await session.commit()

    return {
        "id": config.id,
        "connection_id": config.connection_id,
        "filter_fields": [f.model_dump() for f in body.filter_fields],
        "updated_at": _fmt(config.updated_at),
    }


# ---------------------------------------------------------------------------
# Filter options (live from analytics DB)
# ---------------------------------------------------------------------------


async def _analytics_db(
    conn_id: ConnectionId, session: DBSession, registry: BackendRegistryDep
) -> AsyncIterator[AnalyticsDatabase]:
    db = await open_analytics_db(conn_id, session, registry)
    try:
        yield db
    finally:
        db.close()


_AnalyticsDB = Annotated[AnalyticsDatabase, Depends(_analytics_db)]


@router.get("/{conn_id}/filter-options", summary="The values of the filters")
def get_filter_options(db: _AnalyticsDB) -> dict[str, list[str]]:
    """The values of each filter, by its `ref`. The most common first."""
    return db.get_filter_options()


@described
class FieldOptions(TypedDict):
    field: str
    """The property."""
    values: list[str]
    """Its values in the first 50,000 events: the 200 most common, in alphabetical order."""


@router.get("/{conn_id}/field-options", summary="The values of a property")
def get_field_options(
    db: _AnalyticsDB,
    field: Annotated[
        str,
        Query(
            description="A property, by its name in `/api/pivot/options`",
            json_schema_extra=PROPERTY,
        ),
    ],
) -> FieldOptions:
    """What `filters` can keep of a property."""
    return {"field": field, "values": db.get_field_options(field)}


# ---------------------------------------------------------------------------
# Connection string (read-only, password redacted)
# ---------------------------------------------------------------------------


@described
class ConnectionString(TypedDict):
    connection_string: str | None
    """The address of the database, without the password."""


@router.get("/{conn_id}/string", summary="The address of the database")
async def get_connection_string(
    conn_id: ConnectionId, session: DBSession
) -> ConnectionString:
    """Where the database is, in one line."""
    conn = await _get_connection_or_404(conn_id, session)
    try:
        creds = decrypt_credentials(conn.credentials_encrypted)
    except ValueError:
        raise HTTPException(500, "Failed to decrypt credentials") from None
    backend = get_backend(conn.db_type)
    credentials = read_credentials(backend, creds)
    return {"connection_string": backend.connection_string(credentials)}


# ---------------------------------------------------------------------------
# Credentials (masked)
# ---------------------------------------------------------------------------


@described
class SavedCredentials(TypedDict):
    fields: dict[str, Any]
    """What opens the database. A password, a token or a key is `null`."""


@router.get("/{conn_id}/credentials", summary="The credentials")
async def get_connection_credentials(
    conn_id: ConnectionId, session: DBSession
) -> SavedCredentials:
    """What was saved, without the secrets."""
    conn = await _get_connection_or_404(conn_id, session)
    try:
        creds = decrypt_credentials(conn.credentials_encrypted)
        return {
            "fields": {
                k: None if any(word in k.lower() for word in SECRETS) else v
                for k, v in creds.items()
            }
        }
    except ValueError:
        raise HTTPException(500, "Failed to decrypt credentials") from None


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _schema_config_response(config: ConnectionSchemaConfig) -> dict:
    return {
        "id": config.id,
        "connection_id": config.connection_id,
        "user_id_field": config.user_id_field,
        "timestamp_field": config.timestamp_field,
        "event_name_field": config.event_name_field,
        "events_table": config.events_table,
        "events_query": config.events_query,
        "answers": config.answers,
        "session_timeout_minutes": config.session_timeout_minutes,
        "resurrection_window_days": config.resurrection_window_days,
        "power_user_threshold_days": config.power_user_threshold_days,
        "query_timeout_seconds": config.query_timeout_seconds,
        "max_concurrent_queries": config.max_concurrent_queries,
        "email_field": config.email_field,
        "first_name_field": config.first_name_field,
        "last_name_field": config.last_name_field,
        "date_of_birth_field": config.date_of_birth_field,
        "phone_field": config.phone_field,
        "custom_properties": [
            {
                "id": p.id,
                "name": p.name,
                "path": p.path,
                "type": p.type,
                "category": p.category,
            }
            for p in sorted(config.custom_properties, key=lambda x: x.sort_order)
        ],
        "updated_at": _fmt(config.updated_at),
    }

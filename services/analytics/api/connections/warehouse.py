"""The warehouse behind a connection, for the routes that look inside it."""

from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, HTTPException, Path
from pydantic import BaseModel

from services.analytics.backends import get_backend
from services.analytics.backends.base import DatabaseBackend
from services.analytics.product_db.deps import DBSession
from services.analytics.product_db.models import Connection
from services.analytics.services.credentials import read_credentials
from services.analytics.services.crypto import decrypt_credentials
from services.analytics.services.pool import _pool_get


@dataclass
class Warehouse:
    connection_id: str
    db_type: str
    backend: DatabaseBackend
    credentials: BaseModel

    @contextmanager
    def connect(self) -> Generator[Any]:
        """The shared connection, on engines that keep one, or a new one."""
        if self.backend.use_pool:
            key = self.backend.pool_key(self.connection_id, self.credentials)
            yield _pool_get(key, lambda: self.backend.open(self.credentials))[0]
        else:
            with self.connect_alone() as conn:
                yield conn

    @contextmanager
    def connect_alone(self) -> Generator[Any]:
        conn = self.backend.open(self.credentials, read_only=True)
        try:
            yield conn
        finally:
            conn.close()


@contextmanager
def explained(what: str) -> Generator[None]:
    """Says why a warehouse did not answer, instead of a server error."""
    try:
        yield
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(400, f"{what} failed: {error}") from error


ConnectionId = Annotated[
    str, Path(description="The connection, by its id in `/api/connections`")
]


async def get_warehouse(conn_id: ConnectionId, session: DBSession) -> Warehouse:
    connection = await session.get(Connection, conn_id)
    if not connection:
        raise HTTPException(404, "Connection not found")
    try:
        backend = get_backend(connection.db_type)
        raw = decrypt_credentials(connection.credentials_encrypted)
        credentials = read_credentials(backend, raw)
        return Warehouse(conn_id, connection.db_type, backend, credentials)
    except ValueError as error:
        raise HTTPException(500, str(error)) from error


WarehouseDep = Annotated[Warehouse, Depends(get_warehouse)]

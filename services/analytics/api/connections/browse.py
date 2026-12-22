"""What a warehouse contains: catalogs, schemas, tables, columns.

Plain functions, not `async`: FastAPI runs them in threads, so a warehouse that is
slow to answer does not stop everyone else.
"""

from collections.abc import Generator
from contextlib import contextmanager

from fastapi import APIRouter, HTTPException

from services.analytics.backends._utils import validate_identifier

from .warehouse import WarehouseDep

router = APIRouter()


@contextmanager
def _explained(what: str) -> Generator[None]:
    try:
        yield
    except Exception as error:
        raise HTTPException(400, f"{what} failed: {error}") from error


def _check(**identifiers: str | None) -> None:
    try:
        for label, value in identifiers.items():
            validate_identifier(value, label=label)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@router.get("/{conn_id}/browse")
def browse_connection(
    warehouse: WarehouseDep, catalog: str | None = None, schema: str | None = None
):
    """One level of the tree: what is in this catalog, or in this schema."""
    _check(catalog=catalog, schema=schema)
    with _explained("Browse"), warehouse.connect() as conn:
        return {"items": warehouse.backend.browse(conn, catalog=catalog, schema=schema)}


@router.get("/{conn_id}/tables")
def list_tables(warehouse: WarehouseDep):
    """Every table, in one list, for the Query Studio catalog."""
    with _explained("Browse"), warehouse.connect() as conn:
        return {"tables": list(_tables(warehouse.backend, conn))}


def _tables(
    backend, conn, catalog: str | None = None, schema: str | None = None
) -> Generator[dict]:
    for item in backend.browse(conn, catalog=catalog, schema=schema):
        name = item.get("name", "")
        if item.get("kind") == "table":
            yield {
                "catalog": catalog,
                "table_schema": schema,
                "name": name,
                "full_name": item.get("full_name") or name,
            }
        elif item.get("kind") == "schema":
            yield from _tables(backend, conn, catalog, name)
        elif item.get("kind") == "catalog":
            yield from _tables(backend, conn, name)


@router.get("/{conn_id}/columns")
def list_columns(warehouse: WarehouseDep, table: str):
    """The columns of a table, given by its full name."""
    _check(table=table)
    with _explained("Column fetch"), warehouse.connect() as conn:
        return {"columns": warehouse.backend.get_columns_for_browse(conn, table)}

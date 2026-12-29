"""What a warehouse contains: catalogs, schemas, tables, columns.

Plain functions, not `async`: FastAPI runs them in threads, so a warehouse that is
slow to answer does not stop everyone else.
"""

from collections.abc import Generator
from typing import Annotated, Literal, TypedDict

from fastapi import HTTPException, Query

from services.analytics.api.described import DescribedRouter, described
from services.analytics.backends._utils import validate_identifier

from .warehouse import WarehouseDep, explained

router = DescribedRouter()


def _check(**identifiers: str | None) -> None:
    try:
        for label, value in identifiers.items():
            validate_identifier(value, label=label)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error


@described
class Level(TypedDict):
    name: str
    """Its name."""
    full_name: str
    """Its name with those of its schema and of its catalog."""
    kind: Literal["catalog", "schema", "table"]
    """What it is."""


@described
class Levels(TypedDict):
    items: list[Level]
    """What is inside."""


@described
class Table(TypedDict):
    catalog: str | None
    """Its catalog, on the databases that have some."""
    table_schema: str | None
    """Its schema."""
    name: str
    """Its name."""
    full_name: str
    """What a query calls it."""


@described
class Tables(TypedDict):
    tables: list[Table]
    """Every table that the account can see."""


@described
class Columns(TypedDict):
    columns: list[str]
    """Their names."""


@router.get(
    "/{conn_id}/browse", summary="What is in the database", response_model=Levels
)
def browse_connection(
    warehouse: WarehouseDep,
    catalog: Annotated[
        str | None, Query(description="Only what is in this catalog")
    ] = None,
    schema: Annotated[
        str | None, Query(description="Only what is in this schema")
    ] = None,
) -> dict:
    """One level: the catalogs, then the schemas of one, then the tables of one."""
    _check(catalog=catalog, schema=schema)
    with explained("Browse"), warehouse.connect() as conn:
        return {"items": warehouse.backend.browse(conn, catalog=catalog, schema=schema)}


@router.get("/{conn_id}/tables", summary="The tables")
def list_tables(warehouse: WarehouseDep) -> Tables:
    """All of them, in one list."""
    with explained("Browse"), warehouse.connect() as conn:
        return {"tables": list(_tables(warehouse.backend, conn))}


def _tables(
    backend, conn, catalog: str | None = None, schema: str | None = None
) -> Generator[Table]:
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


@router.get("/{conn_id}/columns", summary="The columns of a table")
def list_columns(
    warehouse: WarehouseDep,
    table: Annotated[
        str, Query(description="Its `full_name`, in `/tables`", examples=["events"])
    ],
) -> Columns:
    """Their names, in the order of the table."""
    _check(table=table)
    with explained("Column fetch"), warehouse.connect() as conn:
        return {"columns": warehouse.backend.get_columns_for_browse(conn, table)}

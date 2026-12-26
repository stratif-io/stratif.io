"""What we ask BigQuery, as whom, and how much a question can cost.

Its API is asked for the tables and for their first rows: this is free. A query is paid by
what it reads, so each one has a limit.
"""

import json
import math
import re
from collections.abc import Generator, Iterable, Sequence
from contextlib import contextmanager
from datetime import UTC, date, datetime

import google.auth
from google.api_core.client_options import ClientOptions
from google.api_core.exceptions import ClientError, GoogleAPIError
from google.auth.credentials import AnonymousCredentials
from google.auth.exceptions import DefaultCredentialsError, GoogleAuthError
from google.cloud import bigquery
from google.cloud.bigquery.enums import JobCreationMode, QueryApiMethod
from google.cloud.bigquery.retry import DEFAULT_JOB_RETRY, DEFAULT_RETRY
from google.oauth2 import service_account
from requests import RequestException

from services.analytics.backends.base import TooMuchToRead
from services.analytics.backends.bigquery.credentials import BigQueryCredentials
from services.analytics.backends.bigquery.period import written

GB = 10**9
# With this one, no query can write, whatever the roles of the account. A machine of
# Compute Engine is the exception: it has its own, and gives no other.
READ_ONLY = "https://www.googleapis.com/auth/bigquery.readonly"
READ_AND_WRITE = "https://www.googleapis.com/auth/bigquery"
# For a request, then for a query, that can wait for its turn.
SECONDS = 30
QUERY_SECONDS = 120
# Left alone, the client tries again for ten minutes.
AGAIN = DEFAULT_RETRY.with_timeout(SECONDS)
QUERY_AGAIN = DEFAULT_JOB_RETRY.with_timeout(SECONDS)
# An answer is kept as long as its connection, ten minutes, unless it is very long.
ROWS_KEPT = 10_000

_TOO_MUCH = re.compile(r"limit for bytes billed: \d+\. (\d+) or higher")
_DAILY = re.compile(r"(.+_)(\d{4})(\d\d)(\d\d)")
_DAILY_TABLES = re.compile(r"`([^`.]+\*)`")
# The API still gives the names of the first SQL of BigQuery.
_TYPES = {"INTEGER": "INT64", "FLOAT": "FLOAT64", "BOOLEAN": "BOOL", "RECORD": "STRUCT"}
_PARAMS: dict[type, str] = {bool: "BOOL", int: "INT64", float: "FLOAT64"}


class Refused(Exception):
    """What BigQuery says of a question, for the person who asked."""


class Connection:
    """A client is made for several threads. This one always has the same limits."""

    def __init__(self, credentials: BigQueryCredentials, read_only: bool = True):
        project, _, dataset = credentials.dataset.rpartition(".")
        self.dataset = bigquery.DatasetReference(
            project or credentials.project, dataset
        )
        self._gb_per_query = credentials.gb_per_query
        self._read_only = read_only
        self._answers: dict[tuple[str, str], list[tuple]] = {}
        self._client = bigquery.Client(
            project=credentials.project,
            credentials=_identity(credentials, read_only),
            client_options=ClientOptions(api_endpoint=credentials.endpoint),
            # A short query answers at once, without the paperwork of a job.
            default_job_creation_mode=JobCreationMode.JOB_CREATION_OPTIONAL,
            default_query_job_config=bigquery.QueryJobConfig(
                default_dataset=self.dataset,
                maximum_bytes_billed=int(credentials.gb_per_query * GB),
                job_timeout_ms=QUERY_SECONDS * 1000,
                # A date without a time zone. A project can have another default.
                connection_properties=[bigquery.ConnectionProperty("time_zone", "UTC")],
            ),
        )
        try:
            with self._explained():
                found = self._client.get_dataset(
                    self.dataset, retry=AGAIN, timeout=SECONDS
                )
        except Refused as refused:
            raise ConnectionError(str(refused)) from refused
        self._location = found.location

    @property
    def project(self) -> str:
        """The one that pays."""
        return self._client.project

    def close(self) -> None:
        self._client.close()

    def answer(self, query: str, params: Sequence[object] | None) -> list[tuple]:
        """The rows. The same question is not paid twice.

        BigQuery does it too, but not for the tables that have a day in their name.
        """
        question = query, repr(params)
        if (rows := self._answers.get(question)) is None:
            _, rows = self.ask(query, params)
            if self._read_only and len(rows) <= ROWS_KEPT:
                self._answers[question] = rows
        return list(rows)

    def ask(
        self, query: str, params: Sequence[object] | None = None
    ) -> tuple[list[str], list[tuple]]:
        """The names of the columns, and the rows."""
        params = params or []
        config = bigquery.QueryJobConfig(
            query_parameters=[_typed(value) for value in params]
        )
        with self._explained():
            rows = self._client.query_and_wait(
                self._whole(query, params),
                job_config=config,
                # Where the data is: Google could keep the query elsewhere without it.
                location=self._location,
                api_timeout=SECONDS,
                wait_timeout=QUERY_SECONDS,
                retry=AGAIN,
                job_retry=QUERY_AGAIN,
            )
            names = [column.name for column in rows.schema]
            return names, [tuple(map(_naive, row.values())) for row in rows]

    def plan(self, query: str) -> Sequence[bigquery.SchemaField]:
        """The columns that a query would give. It does not run, and is free."""
        with self._explained():
            job = self._client.query(
                self._whole(query, []),
                job_config=bigquery.QueryJobConfig(dry_run=True),
                location=self._location,
                # The other method needs a token that can write.
                api_method=QueryApiMethod.QUERY,
                retry=AGAIN,
                timeout=SECONDS,
            )
            return job.schema or []

    def tables(
        self, dataset: bigquery.DatasetReference | None = None
    ) -> dict[str, bigquery.TableReference]:
        """The tables by their name, with the one that has their columns.

        A table for each day is a single table, ``events_*``, that looks like the last.
        """
        with self._explained():
            listed = self._client.list_tables(
                dataset or self.dataset, page_size=1000, retry=AGAIN, timeout=SECONDS
            )
            names = sorted(table.table_id for table in listed)
        return {
            _without_its_day(name): (dataset or self.dataset).table(name)
            for name in names
        }

    def describe(self, name: str) -> bigquery.Table:
        """A table, with its columns."""
        *place, table = name.split(".")
        dataset = self.dataset
        if place:
            project = place[0] if len(place) == 2 else self.project
            dataset = bigquery.DatasetReference(project, place[-1])
        if table.endswith("*"):
            found = self.tables(dataset).get(table)
            if not found:
                raise Refused(f"Not found: Table {name}")
            return self.get(found)
        return self.get(dataset.table(table))

    def get(self, table: bigquery.TableReference) -> bigquery.Table:
        with self._explained():
            return self._client.get_table(table, retry=AGAIN, timeout=SECONDS)

    def first_rows(
        self, table: bigquery.Table, columns: Iterable[str], limit: int
    ) -> list[dict]:
        """Free, but only for a table: a view is a query."""
        fields = [field for field in table.schema if field.name in set(columns)]
        if table.table_type != "TABLE" or not fields:
            return []
        with self._explained():
            rows = self._client.list_rows(
                table, fields, max_results=limit, retry=AGAIN, timeout=SECONDS
            )
            return [
                {name: _naive(value) for name, value in row.items()} for row in rows
            ]

    def _whole(self, query: str, params: Sequence[object]) -> str:
        """The query, with its period, and with the dataset of the daily tables.

        BigQuery wants it with a ``*``, even when it is the default one.
        """
        place = f"{self.dataset.project}.{self.dataset.dataset_id}"
        return _DAILY_TABLES.sub(rf"`{place}.\1`", written(query, params))

    @contextmanager
    def _explained(self) -> Generator[None]:
        """Errors that say what is wrong, without the address that was asked."""
        try:
            yield
        except ClientError as error:
            reason, message = _reason(error)
            if found := _TOO_MUCH.search(message):
                needed = math.ceil(10 * int(found[1]) / GB) / 10
                raise TooMuchToRead(
                    f"This would read {needed:,.1f} GB, and this connection stops at "
                    f"{self._gb_per_query:,g} GB. Choose a shorter period, or a higher "
                    "limit in the settings of the connection."
                ) from error
            # The other limit, for a day, that people can set in their project.
            is_quota = reason == "quotaExceeded"
            raise (TooMuchToRead if is_quota else Refused)(message) from error
        except TimeoutError as error:
            raise Refused(
                f"BigQuery did not answer within {QUERY_SECONDS} seconds."
            ) from error
        except (GoogleAPIError, GoogleAuthError, RequestException) as error:
            raise ConnectionError(_reason(error)[1]) from error


def _reason(error: Exception) -> tuple[str, str]:
    """The code of an error, and its message without the address that was asked."""
    for said in getattr(error, "errors", None) or []:
        if isinstance(said, dict) and said.get("message"):
            return said.get("reason", ""), said["message"]
    return "", str(error.args[0] if error.args else type(error).__name__)


def _identity(credentials: BigQueryCredentials, read_only: bool):
    scopes = [READ_ONLY if read_only else READ_AND_WRITE]
    if credentials.endpoint:
        return AnonymousCredentials()
    if credentials.service_account_key:
        try:
            return service_account.Credentials.from_service_account_info(
                json.loads(credentials.service_account_key), scopes=scopes
            )
        except (ValueError, TypeError, AttributeError):
            # Not a word of what was given: it can be half a key.
            raise ConnectionError(
                "This is not the JSON key of a service account. Paste the whole file."
            ) from None
    try:
        return google.auth.default(scopes=scopes)[0]
    except DefaultCredentialsError:
        raise ConnectionError(
            "There is no key, and this server has no Google account of its own. "
            "Paste the JSON key of a service account."
        ) from None


def columns_of(
    fields: Iterable[bigquery.SchemaField], inside: str = ""
) -> dict[str, str]:
    """The type of each column, and of each field of a record: ``geo.country``."""
    found: dict[str, str] = {}
    for one in fields:
        name = f"{inside}{one.name}"
        kind = _TYPES.get(one.field_type, one.field_type)
        found[name] = "ARRAY" if one.mode == "REPEATED" else kind
        if found[name] == "STRUCT":
            found |= columns_of(one.fields, f"{name}.")
    return found


def _without_its_day(name: str) -> str:
    """``events_20240131`` is one of ``events_*``."""
    if found := _DAILY.fullmatch(name):
        try:
            date(int(found[2]), int(found[3]), int(found[4]))
        except ValueError:
            return name
        return f"{found[1]}*"
    return name


def _typed(value: object) -> bigquery.ScalarQueryParameter:
    """BigQuery reads a text as a date where it waits for one, and as nothing else."""
    if isinstance(value, bool | int | float):
        return bigquery.ScalarQueryParameter(None, _PARAMS[type(value)], value)
    text = None if value is None else str(value)
    return bigquery.ScalarQueryParameter(None, "STRING", text)


def _naive(value: object) -> object:
    """The other engines give a moment in UTC, that does not say so."""
    if isinstance(value, datetime) and value.tzinfo:
        return value.astimezone(UTC).replace(tzinfo=None)
    return value

"""BigQuery on this machine: https://github.com/goccy/bigquery-emulator.

It is an imitation, and it accepts more than BigQuery does. ``stricter`` refuses what the
documentation refuses, and goes around what the emulator does not do.
"""

import re
from collections.abc import Generator
from contextlib import contextmanager
from threading import local

import pytest
from google.cloud import bigquery

from services.analytics.backends._utils import write_params
from services.analytics.backends.bigquery import connection
from services.analytics.backends.bigquery.connection import Connection, Refused
from services.analytics.breaks import search

IMAGE = "ghcr.io/goccy/bigquery-emulator:0.8.1"
PORT = 9050
# It answers when a query is over, and compares each row of a join with all the others.
PATIENCE = 600


@contextmanager
def emulated(dataset: str) -> Generator[dict]:
    """A server with a single dataset, and how to reach it.

    With two of them, a table without its dataset would be the first that has its name.
    """
    from testcontainers.core.container import DockerContainer
    from testcontainers.core.wait_strategies import HttpWaitStrategy

    is_ready = HttpWaitStrategy(PORT, "/discovery/v1/apis/bigquery/v2/rest")
    image = DockerContainer(IMAGE).with_exposed_ports(PORT).waiting_for(is_ready)
    with image.with_command(f"--project=emulated --dataset={dataset}") as server:
        address = f"{server.get_container_host_ip()}:{server.get_exposed_port(PORT)}"
        yield {
            "project": "emulated",
            "dataset": dataset,
            "endpoint": f"http://{address}",
        }


@contextmanager
def stricter() -> Generator[None]:
    """What the emulator lacks, for as long as the tests last."""
    ask, plan, first_rows = Connection.ask, Connection.plan, Connection.first_rows
    send = bigquery.Client.query_and_wait
    last = local()

    def ask_for_names(self, query, params=None):
        names, rows = ask(self, query, params)
        # It looks at all its jobs again for each question: a thousand make it slow.
        self._client.delete_job_metadata(last.job_id, retry=None)
        if len({name.lower() for name in names}) < len(names):
            raise Refused(f"Duplicate column names in the result: {names}")
        return names, rows

    def plan_and_run(self, query):
        """A plan has no columns here: those of the query, for no row."""
        plan(self, query)
        for_no_row = f"{query.removesuffix(' LIMIT 0')} LIMIT 0"
        return self._client.query_and_wait(self._whole(for_no_row, [])).schema

    def whole_rows(self, table, columns, limit):
        """Every column comes, whatever was asked."""
        every = [column.name for column in table.schema]
        rows = first_rows(self, table, every, limit)
        return [{name: row.get(name) for name in columns} for row in rows]

    def send_by_name(self, query, *, job_config=None, **asked):
        """``@p0`` for a ``?``: here, only a name keeps its type.

        Without it, a text could be compared with a number, which BigQuery refuses.
        """
        if job_config and job_config.query_parameters:
            query = write_params(query, "@p{}".format)
            job_config.query_parameters = [
                _InText(f"p{number}", one.type_, one.value)
                for number, one in enumerate(job_config.query_parameters)
            ]
        rows = send(self, query, job_config=job_config, **asked)
        last.job_id = rows.job_id
        return rows

    with pytest.MonkeyPatch.context() as patched:
        # Every mistake is an internal error here, which is worth a new try.
        patched.setattr(connection, "QUERY_AGAIN", None)
        patched.setattr(connection, "AGAIN", connection.AGAIN.with_timeout(PATIENCE))
        patched.setattr(connection, "SECONDS", PATIENCE)
        patched.setattr(search, "LONGEST", PATIENCE)
        patched.setattr(Connection, "ask", ask_for_names)
        patched.setattr(Connection, "plan", plan_and_run)
        patched.setattr(Connection, "first_rows", whole_rows)
        patched.setattr(bigquery.Client, "query_and_wait", send_by_name)
        yield


class _InText(bigquery.ScalarQueryParameter):
    """The API says that a value is a text. The client sends a number as a number."""

    def to_api_repr(self) -> dict:
        told = super().to_api_repr()
        value = told["parameterValue"]["value"]
        told["parameterValue"]["value"] = value if value is None else str(value)
        return told


_TYPES = {"VARCHAR": "STRING", "INTEGER": "INT64", "FLOAT": "FLOAT64"}


def translated(script: str) -> str:
    """The tables of a test, that are written for the other engines.

    Every column can be NULL without a word. A moment that is written in a query says its
    time zone: the emulator would take the one of Los Angeles.
    """
    script = re.sub(r"\bVARCHAR\b|\bINTEGER\b|\bFLOAT\b", _type_of, script)
    script = re.sub(r"\b(STRING|INT64|FLOAT64|TIMESTAMP|DATE) NULL\b", r"\1", script)
    moment = r"(?<!DATETIME )'(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)'"
    return re.sub(moment, r"TIMESTAMP '\1+00'", script)


def _type_of(found: re.Match) -> str:
    return _TYPES[found[0]]

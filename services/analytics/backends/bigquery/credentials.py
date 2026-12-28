from typing import Annotated

from pydantic import Field, StringConstraints

from services.analytics.backends.base import Credentials

# Between the backticks of a query, where nothing else can go.
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_.:\-]+$")
]


class BigQueryCredentials(Credentials):
    # The project that pays for the queries.
    project: Name
    # ``sales``, or ``other-project.sales`` when another project has the data.
    dataset: Name
    # The JSON key of a service account. Without one, the server has its own identity.
    service_account_key: str | None = None
    # A query that would read more does not run, and costs nothing.
    gb_per_query: float = Field(25, gt=0)
    # Where an imitation of BigQuery answers. No key is ever sent there.
    endpoint: str | None = None

    model_config = {"extra": "ignore"}

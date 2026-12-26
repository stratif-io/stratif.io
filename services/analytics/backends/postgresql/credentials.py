from services.analytics.backends.base import Credentials


class PostgreSQLCredentials(Credentials):
    host: str
    port: int = 5432
    database: str
    user: str
    password: str
    sslmode: str | None = None

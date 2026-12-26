from services.analytics.backends.base import Credentials


class ClickHouseCredentials(Credentials):
    host: str
    port: int = 8443
    database: str
    user: str
    password: str
    secure: bool = True
    always_final: bool = False

from services.analytics.backends.base import Credentials


class MySQLCredentials(Credentials):
    host: str
    port: int = 3306
    database: str
    user: str
    password: str

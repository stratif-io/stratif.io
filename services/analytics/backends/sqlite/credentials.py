from services.analytics.backends.base import Credentials


class SQLiteCredentials(Credentials):
    file_path: str

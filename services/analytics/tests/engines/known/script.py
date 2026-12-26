"""What it takes to write the tables of a tool, as the tool does."""


def insert(table: str, **values: object) -> str:
    texts = ", ".join(map(_sql, values.values()))
    return f"INSERT INTO {table} ({', '.join(values)}) VALUES ({texts})"


def _sql(value: object) -> str:
    return "NULL" if value is None else f"'{value}'"

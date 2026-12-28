"""What it takes to write the tables of a tool, as the tool does."""


def insert(table: str, **values: object) -> str:
    texts = ", ".join(map(_sql, values.values()))
    return f"INSERT INTO {table} ({', '.join(values)}) VALUES ({texts})"


def _sql(value: object) -> str:
    if value is None:
        return "NULL"
    # Not every warehouse reads a number in a text.
    return str(value) if isinstance(value, int | float) else f"'{value}'"

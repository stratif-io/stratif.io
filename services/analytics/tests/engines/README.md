# Every engine, one behaviour

These tests run the same questions on each database we support. They need no
setup: `uv run pytest services/analytics/tests/engines`. Add `-k postgresql` for
a single engine.

| Engine     | Where it runs                                             |
| ---------- | --------------------------------------------------------- |
| DuckDB     | a temporary file                                          |
| SQLite     | a temporary file                                          |
| PostgreSQL | a container. Skipped without Docker, required in CI       |
| ClickHouse | a container. Skipped without Docker, required in CI       |
| Snowflake  | [fakesnow](https://github.com/tekumara/fakesnow), locally |
| Databricks | a real account only, except the tests of the backend      |

- `test_golden.py`: every page returns the numbers stored in `golden/`.
- `test_api.py`: credentials, schema detection, and every page without dates.
- `test_silence.py`: a warehouse that does not answer slows nobody else down.
- `test_connection.py`, `test_dialect.py`, `test_queries.py`, `test_schema.py`:
  the backend classes alone. Databricks is imitated by `databricks_stub.py`.

## With a real Snowflake or Databricks account

Copy `connections.yaml.example` to `connections.yaml` at the root of the
repository, fill in the engine and set `enabled: true`. The tests create two
tables, `deterministic_events` and `test_events`, and drop them at the end.

Neither imitation proves that the SQL runs on the real thing. Fakesnow and the
Databricks stub translate it to DuckDB, so run the tests on a real account after
changing one of these two backends.

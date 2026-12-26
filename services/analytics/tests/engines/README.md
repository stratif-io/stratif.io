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
| BigQuery   | an imitation. Skipped without Docker, required in CI      |

- `test_golden.py`: every page returns the numbers stored in `golden/`.
- `test_api.py`: credentials, schema detection, every page without dates, and what
  a page can be asked: a search, a limit.
- `test_scope.py`: the filters and the dates keep the same events on every page.
- `test_accepted.py`: which properties, units and texts a question can have.
- `test_mission_control.py`, `test_retention.py`: a period that is not over is
  compared with the same hours before, and a unit that is not over stays empty.
- `test_trend.py`: each line of Mission Control. A point is the number of its day, week
  or month alone.
- `test_paths.py`, `test_visits.py`: what people do next, and when a visit ends.
- `test_properties.py`: events that lack a property, texts that are not numbers.
- `analyses/`: each question of `analyses/standard/` on a small story, and the same
  answer on every engine.
- `test_first_steps.py`: the funnel that is proposed first.
- `test_events_query.py`: events that come from a query, and not from a table.
- `known/`: the tables of each tool that we know, as the tool creates them.
- `test_unknown_database.py`, `test_misleading_database.py`, `test_tracking_database.py`:
  what the search guesses of a shop, of names that say something else, and of a table
  that names its events.
- `test_bigquery_tables.py`: a table for each day, records inside a row, and pages that
  only read the days of the question. A page that has a period is there by itself: if it
  needs more words than its period, say them in `NEEDED`.
- `test_silence.py`: a warehouse that does not answer slows nobody else down.
- `test_connection.py`, `test_dialect.py`, `test_queries.py`, `test_schema.py`:
  the backend classes alone. Databricks is imitated by `databricks_stub.py`.

Most tests share the events of `dataset.py`. A module that needs its own replaces
the fixture `connection`, as `test_visits.py` does. One that needs its own tables
calls `filled`.

## With a real Snowflake or Databricks account

Copy `connections.yaml.example` to `connections.yaml` at the root of the
repository, fill in the engine and set `enabled: true`. The tests create the table
`deterministic_events` and others that start with `test_`, and drop them at the end.

Neither imitation proves that the SQL runs on the real thing. Fakesnow and the
Databricks stub translate it to DuckDB, so run the tests on a real account after
changing one of these two backends.

## The emulator of BigQuery

No test here talks to Google, and none can sign in: `conftest.py`, at the root, hides the
Google account of your computer.

[The emulator](https://github.com/goccy/bigquery-emulator) reads our SQL with the grammar
of Google, and answers with SQLite. A function that does not exist is an error, and so are
two types that BigQuery does not compare. What it accepts and BigQuery refuses, such as
two columns of the same name, is added by `bigquery_emulator.py`. When it is the one that
is wrong, the test is marked, with the page of the documentation that says so.

It knows nothing of the bill: what a query reads, the limit, the plan that is free, the
tables that are cut by days. It also takes any key. What we send to Google for all this,
and what we make of the answers, is in `test_backends_bigquery.py`, on a small server that
says what a test wants it to say. How the days of a question reach the table is in
`test_bigquery_period.py`: they are read in the SQL of the page, and a condition that is
not understood costs the whole history.

So run the tests on a real project after a change in this backend: fill in `bigquery` in
`connections.yaml`, with the key of an account that has the roles **BigQuery Job User** and
**BigQuery Data Editor** on a project made for this. They create the same tables, and
datasets that start with `test_`, and drop them at the end. The project needs a billing
account: [without one](https://docs.cloud.google.com/bigquery/docs/sandbox), Google refuses
to insert rows.

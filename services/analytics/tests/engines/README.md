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
- `test_api.py`: credentials, schema detection, every page without dates, and what
  a page can be asked: a search, a limit.
- `test_scope.py`: the filters and the dates keep the same events on every page.
- `test_accepted.py`: which properties, units and texts a question can have.
- `test_mission_control.py`, `test_retention.py`: a period that is not over is
  compared with the same hours before, and a unit that is not over stays empty.
- `test_trend.py`: each line of Mission Control. A point is the number of its day, week
  or month alone.
- `test_paths.py`, `test_visits.py`: what people do next, and when a visit ends.
- `test_funnel.py`: how far each group goes, and that its people are those of the thread.
- `test_thread.py`: the people that each click keeps, one click after the other, and the
  same people on every page.
- `test_story.py`: what happened in a period, and that its numbers are those of the thread.
- `test_loyalty.py`: on how many days people came, and since when they are away.
- `test_breaks.py`: what goes wrong without anybody asking, hidden in a few events, and
  that its numbers are those of the thread.
- `test_breaks_are_fair.py`: what looks like it and is not: a holiday, a season, a habit,
  an event that is sent twice, orders that are not loaded yet.
- `test_breaks_and_publics.py`: what moves for everybody, because other people come, or
  because nothing says any more where they come from. And what goes better.
- `test_properties.py`: events that lack a property, texts that are not numbers.
- `analyses/`: each question of `analyses/standard/` on a small story, and the same
  answer on every engine.
- `test_first_steps.py`: the funnel that is proposed first.
- `test_events_query.py`: events that come from a query, and not from a table.
- `known/`: the tables of each tool that we know, as the tool creates them.
- `test_unknown_database.py`, `test_misleading_database.py`, `test_tracking_database.py`:
  what the search guesses of a shop, of names that say something else, and of a table
  that names its events.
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

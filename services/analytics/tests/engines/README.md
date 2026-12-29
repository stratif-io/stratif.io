# Every engine, one behaviour

These tests run the same questions on each database we support. They need no
setup: `uv run pytest services/analytics/tests/engines`. Add `-k postgresql` for
a single engine.

| Engine     | Where it runs                                                  |
| ---------- | -------------------------------------------------------------- |
| DuckDB     | a temporary file                                               |
| SQLite     | a temporary file                                               |
| PostgreSQL | a container. Skipped without Docker, required in CI            |
| MySQL      | a container. Skipped without Docker, required in CI            |
| MariaDB    | a container. Skipped without Docker, required in CI            |
| ClickHouse | a container. Skipped without Docker, required in CI            |
| Snowflake  | an imitation, [fakesnow](https://github.com/tekumara/fakesnow) |
| Databricks | an imitation, `databricks_stub.py`                             |
| BigQuery   | an imitation. Skipped without Docker, required in CI           |

- `test_golden.py`: every page returns the numbers stored in `golden/`.
- `test_api.py`: credentials, schema detection, every page without dates, and what
  a page can be asked: a search, a limit.
- `test_scope.py`: the filters and the dates keep the same events on every page.
- `test_reads.py`: how many times each question reads all the events, as the plan of the
  engine says it. A change that makes it read them more often fails.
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
- `test_without_a_person.py`: events of somebody who did not sign in.
- `analyses/`: each question of `analyses/standard/` on a small story, and the same
  answer on every engine.
- `test_first_steps.py`: the funnel that is proposed first.
- `test_events_query.py`: events that come from a query, and not from a table.
- `test_names.py`: a table called `events`, properties called `Plan` and `plan`.
- `test_columns_with_keys.py`: each type of column where Snowflake and Databricks keep
  the properties of an event.
- `known/`: the tables of each tool that we know, as the tool creates them.
- `test_acts.py`: a tool that says what its people do, one line each.
- `test_unknown_database.py`, `test_misleading_database.py`, `test_tracking_database.py`:
  what the search guesses of a shop, of names that say something else, and of a table
  that names its events.
- `test_dates_with_a_time_zone.py`: the settings of an account do not move the days.
- `test_signing_in.py`: the ways to sign in to Snowflake and Databricks, and what is said
  of a mistake.
- `test_shops.py`: what the search guesses of PrestaShop, Magento and Dolibarr.
- `test_letters.py`: capitals, accents and spaces tell two values apart.
- `test_mysql.py`: what only MySQL and MariaDB do: their session, their types, their
  letters, and an account that can only read.
- `test_bigquery_tables.py`: a table for each day, records inside a row, and pages that
  only read the days of the question. A page that has a period is there by itself: if it
  needs more words than its period, say them in `NEEDED`.
- `test_silence.py`: a warehouse that does not answer slows nobody else down.
- `test_connection.py`, `test_dialect.py`, `test_queries.py`, `test_schema.py`:
  the backend classes alone.

Most tests share the events of `dataset.py`. A module that needs its own replaces
the fixture `connection`, as `test_visits.py` does. One that needs its own tables
calls `filled`.

## Two imitations

No test here talks to Snowflake or to Databricks. In both imitations the real driver
signs in to a small server, over HTTP, and asks its queries there. sqlglot translates them
to DuckDB, so these tests show that our questions give the same numbers, and not that the
warehouse accepts the way we write them. What the reference of each one refuses, and
DuckDB accepts, is added by hand when we find it, with the link to its page:

- `snowflake_stub.py`: a step that reads a table of its own name, an interval that is
  compared, a path in a text, a subquery out of a `WHERE`, a name with the wrong
  capitals. One signs in with a password, a token or a key.
- `databricks_stub.py`: a function that it does not know, `VARCHAR` without a length,
  the text of a `VARIANT` that has names inside, more than 255 parameters. One signs in
  with a token, or as a service principal. The driver does without pyarrow, as in the
  image of stratif.io.

Both refuse a division by zero. In both, a session starts in the time zone of Los
Angeles, and in Snowflake with weeks from Sunday, to show that the app asks for its own.

They say nothing of what only the real ones have: the rights of an account, a warehouse
that sleeps, the time and the price of a query.

## With a real Snowflake or Databricks account

Copy `connections.yaml.example` to `connections.yaml` at the root of the
repository, fill in the engine and set `enabled: true`. The same tests then run on the
account: they create the table `deterministic_events`, and tables and schemas that start
with `test_`, and drop them at the end. The account must be allowed to create a schema.

Start with `test_golden.py`: it asks 36 queries, and compares every page with the known
numbers. All the tests ask about 2,500, one after the other.

Do it after a change in one of these two backends.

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

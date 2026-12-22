# Event simulator

Generates realistic product events: the sample data that comes with stratif.io,
and `uv run seed` to fill a database of your own.

| File                           | What it does                                                               |
| ------------------------------ | -------------------------------------------------------------------------- |
| `stories.json`                 | The stories, for the seeder and for the pages of `apps/event-simulator`    |
| `scenario.py`                  | Reads the settings of a story, and draws who comes, when, and what they do |
| `people.py`                    | Who they are: country, device, name...                                     |
| `engine.py`                    | Puts the two together, and gives events                                    |
| `cli.py`                       | `uv run seed`                                                              |
| `bootstrap_all_connections.py` | Seeds each database of `connections.yaml` and connects stratif.io to it    |
| `seeder_<database>.py`         | Writes the events to one kind of database                                  |
| `sample_db.py`                 | The sample of every install, a DuckDB file that never gets old             |

How to use the seeder, its options and its settings are explained in
[the documentation](https://docs.stratif.io/event-simulator/seeding/).

## The rule that protects your data

The seeder drops and creates tables whose name starts with `stratifio_`, and only
those (`OWNED_PREFIX` in `connections_config.py`). `tests/test_seed_safety.py`
checks it for every database.

## Where the maths are

In the pages, `apps/event-simulator/src/model/`. The seeder has no formula: it draws
people one by one from the same settings, and `tests/test_scenario.py` checks that
the numbers of the pages come out.

## Adding a story

Add it to `stories.json`. The settings are the link of a page: find them by playing.
A fact about a real product needs a source that says it, and a link.

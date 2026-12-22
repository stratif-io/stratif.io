# Event simulator

Generates realistic product events: the sample data that comes with stratif.io,
and `uv run seed` to fill a database of your own.

| File                           | What it does                                                            |
| ------------------------------ | ----------------------------------------------------------------------- |
| `sample_db.py`                 | The sample of every install, a DuckDB file that never gets old          |
| `cli.py`                       | `uv run seed`                                                           |
| `bootstrap_all_connections.py` | Seeds each database of `connections.yaml` and connects stratif.io to it |
| `seeder_<database>.py`         | Writes the events to one kind of database                               |
| `presets/*.yaml`               | The scenarios                                                           |
| `simulator/`                   | The engine: turns a scenario into events                                |

How to use the seeder, its options and the format of a scenario are explained in
[the documentation](https://docs.stratif.io/event-simulator/seeding/).

## The rule that protects your data

The seeder drops and creates tables whose name starts with `stratifio_`, and only
those (`OWNED_PREFIX` in `connections_config.py`). `tests/test_seed_safety.py`
checks it for every database.

## How the engine works

1. **Arrivals.** `growth` gives the curve of new users over time, the dated
   `events` of the scenario raise or lower it (a launch, an outage), and
   the engine draws the users of each day around it.
2. **Lifetimes.** `stickiness` decides on which later days each user is active
   (`simulator/axes/stickiness.py`, `cohort_model.py`).
3. **Sessions.** An active user has sessions at plausible hours of their own time
   zone (`simulator/realism/`). Inside a session, the `markov` chain picks one
   event after the other until `[end]`.

Each axis is a class in `simulator/axes/`, registered in `_defaults.py`. The same
`--seed` gives the same users and events every time, with other user ids.

An `audience` replaces the first two steps (`simulator/audience.py`): it draws the
users that the pages of `apps/event-simulator` describe, with their retention, DAU
and MAU. The formulas are in the pages only.

## Look at a scenario without a database

```bash
uv run python services/event_simulator/tests/visualize_preset.py saas_pmf
```

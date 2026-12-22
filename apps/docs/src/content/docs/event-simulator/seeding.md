---
title: Generating Sample Data
description: Use the stratif.io seeder to generate realistic synthetic analytics events for DuckDB, SQLite, PostgreSQL, ClickHouse, or Databricks. Choose a scenario, tune it, and seed your database in one command.
---

The seeder writes realistic synthetic events to your own database. It is useful for demos, for load tests, and to try stratif.io on your warehouse before your real data arrives.

If you only want something to explore, you do not need it: stratif.io [comes with a sample](/event-simulator/sample-data/).

## Quick start

You need `git` and [`uv`](https://docs.astral.sh/uv/):

```bash
git clone https://github.com/stratif-io/stratif.io.git
cd stratif.io
cp connections.yaml.example connections.yaml
```

In `connections.yaml`, fill in the credentials of your database and set `enabled: true`. Then:

```bash
uv run seed                                 # an online store, about 10,000 users
uv run seed --preset saas_pmf --scale tiny  # another scenario, smaller
uv run seed --list                          # every scenario
uv run seed --describe saas_pmf             # one scenario in detail
uv run seed --only postgresql               # a single database
```

Each scenario gets its own table, named after your choices: `stratifio_saas_pmf_scale_tiny`. The seeder may replace the tables whose name starts with `stratifio_`, and **never touches any other table**.

It also adds a connection to the stratif.io of this folder: run `bun install && bun run dev` to look at the result.

DuckDB, SQLite, PostgreSQL, ClickHouse and Databricks are supported. Snowflake is not yet.

## Scenarios

Each scenario imitates how a real product grew, and has its own events.

| Preset                         | Inspired by                | Events                                                                                                           |
| ------------------------------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `ecommerce_steady` (default)   | Amazon Prime, 2010 to 2015 | `PageView`, `ProductViewed`, `AddToCart`, `CheckoutStarted`, `PurchaseCompleted`                                 |
| `ecommerce_explosive`          | Shopify                    | the same                                                                                                         |
| `retail_declining`             | Sears                      | the same                                                                                                         |
| `marketplace_scaling`          | Airbnb                     | the same                                                                                                         |
| `saas_pmf`                     | Slack                      | `Login`, `ChannelViewed`, `MessageSent`, `FileSent`, `Logout`                                                    |
| `streaming_mature`             | Netflix                    | `AppOpen`, `ContentBrowsed`, `PlaybackStarted`, `PlaybackCompleted`, `EpisodeContinued`                          |
| `casual_game_addictive`        | Candy Crush Saga           | `AppOpen`, `ContentViewed`, `ActionTaken`, `SessionEnd`                                                          |
| `casual_game_flash_in_the_pan` | Flappy Bird                | the same                                                                                                         |
| `casual_game_viral_blowup`     | Wordle                     | the same                                                                                                         |
| `dating_app_churn`             | Tinder                     | the same                                                                                                         |
| `portable_north_pole`          | Portable North Pole        | `AppOpen`, `VideoPersonalized`, `VideoPlayed`, `VideoShared`, `PurchaseStarted`, `PurchaseCompleted`, `AppRated` |

## How much data

| `--scale`         | New users, about | Days |
| ----------------- | ---------------- | ---- |
| `tiny`            | 1,000            | 30   |
| `small` (default) | 10,000           | 90   |
| `medium`          | 100,000          | 180  |
| `large`           | 1,000,000        | 365  |

Expect a few minutes and several gigabytes above `small`. To choose your own numbers, set `SEED_USERS` and `SEED_DAYS`:

```bash
SEED_USERS=2000 SEED_DAYS=60 uv run seed
```

## Changing a scenario

| Option               | Values                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| `--growth`           | `explosive`, `strong`, `steady`, `flat`, `declining`, `hockey_stick`, `seasonal`    |
| `--stickiness`       | `no_one_churns`, `addictive`, `sticky`, `normal`, `churn_heavy`, `one_shot`         |
| `--engagement_depth` | `shallow`, `medium`, `deep`                                                         |
| `--geography`        | `global`, `us_only`, `eu_only`, `apac_only`                                         |
| `--virality`         | `none`, `weak`, `moderate`, `strong_viral`                                          |
| `--noise`            | `none`, `clean`, `moderate`, `campaigns`, `outages`, `ab_tests`, `full`, `explicit` |
| `--seed`             | any number: the same number gives the same users and events                         |

```bash
# A store that loses its customers, good to show retention
uv run seed --preset ecommerce_steady --stickiness churn_heavy
```

## Choosing your retention, DAU and MAU

`--audience` decides who comes and when, from five settings. The scenario still decides what they do once they are there.

```bash
uv run seed --preset saas_pmf --audience "arrivals=200&invites=0.2&leave=0.3&difference=0.5&activity=0.6"
```

| Setting      | Meaning                                                                         |
| ------------ | ------------------------------------------------------------------------------- |
| `arrivals`   | New users per day who find the product by themselves                            |
| `invites`    | K-factor: users that each new user brings, a week later                         |
| `leave`      | Day-1 churn: share of new users who never return, from 0 to 1                   |
| `difference` | How different users are: 0, all alike. Near 1, some never leave, others at once |
| `activity`   | Share of days on which a user who stays is active                               |

These five replace `growth`, `stickiness`, `virality` and the dated events of the scenario. The number of users comes from `arrivals`, so `--scale` only decides the number of days.

To see the retention, DAU and MAU they give before you generate anything, run `bun install && bun run --cwd apps/event-simulator dev:web` and open [http://localhost:5180/active-users](http://localhost:5180/active-users). The page gives you the command.

## Your own scenario

Write a YAML file: how the product grows, its events, and the chances to go from one to the next.

```yaml
name: My app
description: A todo app that grows slowly and keeps its users.

axes:
  growth: steady
  stickiness: sticky
  engagement_depth: medium
  weekly_pattern: weekdays_only

markov:
  events:
    - name: AppOpened
    - name: TaskCreated
    - name: TaskCompleted
  start:
    AppOpened: 1.0
  transitions:
    AppOpened:
      TaskCreated: 0.6
      TaskCompleted: 0.2
      "[end]": 0.2
    TaskCreated:
      TaskCreated: 0.3
      "[end]": 0.7
    TaskCompleted:
      TaskCompleted: 0.4
      "[end]": 0.6
```

```bash
uv run seed --preset ./my_app.yaml
```

The Event Simulator Studio is an editor for these files, with a preview. Run `bun install && bun run dev:simulator`, then open [http://localhost:5180/studio](http://localhost:5180/studio). It never writes to your disk: copy the YAML it shows.

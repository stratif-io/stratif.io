---
title: Generating Sample Data
description: Use the stratif.io seeder to generate realistic synthetic analytics events for DuckDB, SQLite, PostgreSQL, ClickHouse, or Databricks. Choose a story, change it, and seed your database in one command.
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
uv run seed                                 # an online store, about 10,000 users over 90 days
uv run seed --story netflix                 # another story
uv run seed --list                          # every story
uv run seed --users 1000 --days 30          # smaller
uv run seed --only postgresql               # a single database
```

Each story gets its own table: `stratifio_netflix`. The seeder may replace the tables whose name starts with `stratifio_`, and **never touches any other table**.

It also adds a connection to the stratif.io of this folder: run `bun install && bun run dev` to look at the result.

DuckDB, SQLite, PostgreSQL, ClickHouse and Databricks are supported. Snowflake is not yet.

## Stories

Each one shows something that product analytics has to explain. They are inspired by products you know, but their settings are our estimates: **this is not data of these companies**.

| Story                    | What it shows                                                       | Events                                                                           |
| ------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `online_store` (default) | A funnel that loses people at each step, and a campaign             | `PageView`, `ProductViewed`, `AddToCart`, `CheckoutStarted`, `PurchaseCompleted` |
| `netflix`                | A price rise that makes loyal subscribers leave                     | `AppOpen`, `ContentBrowsed`, `PlaybackStarted`, `PlaybackCompleted`              |
| `tinder`                 | A product used many times a day, and left by everyone in the end    | `AppOpen`, `ProfileSwiped`, `MatchMade`, `MessageSent`                           |
| `candy_crush`            | A loyal core that piles up, and a few who pay                       | `AppOpen`, `LevelStarted`, `LevelFailed`, `PurchaseCompleted`                    |
| `flappy_bird`            | Viral growth without retention, stopped in one day                  | `AppOpen`, `GameStarted`, `GameOver`, `ScoreShared`                              |
| `wordle`                 | Viral growth with retention                                         | `PageView`, `GuessSubmitted`, `PuzzleSolved`, `ResultShared`                     |
| `slack`                  | High retention, and nobody on weekends                              | `Login`, `ChannelViewed`, `MessageSent`, `FileSent`                              |
| `duolingo`               | DAU that grows because users come more often, not because more come | `AppOpen`, `LessonStarted`, `LessonCompleted`, `StreakExtended`                  |
| `pokemon_go`             | A wave of new users that hides an ordinary retention                | `AppOpen`, `PokemonSpotted`, `PokemonCaught`, `ItemPurchased`                    |

A story lasts 90 days and ends yesterday. With more `--days`, the ones before are ordinary days.

## Options

| Option       | Meaning                                                                 | Default        |
| ------------ | ----------------------------------------------------------------------- | -------------- |
| `--story`    | The story to tell                                                       | `online_store` |
| `--settings` | What to change in it, see below                                         |                |
| `--users`    | New users in all, about                                                 | 10,000         |
| `--days`     | Number of days, until yesterday                                         | 90             |
| `--seed`     | A number: the same one gives the same users and events, on the same day | 0              |
| `--only`     | A single database of `connections.yaml`                                 | all enabled    |

A story with many sessions a day writes a lot: 10,000 users of `slack` make almost 4 million events. Lower `--users` if your database is slow to fill.

## Changing a story

Pages show each story person by person, with the formulas of its retention, DAU, MAU and conversion. Move a setting, add an outage or a campaign, and watch what it does:

```bash
bun install
bun run dev:simulator   # http://localhost:5180
```

Each page gives the command that sends what you see to your database. What you changed is in `--settings`:

```bash
uv run seed --story netflix --settings "leave=0.1&moments=activity:60:2:0"
```

You can also paste the whole address of the page.

| Setting      | Meaning                                                                           |
| ------------ | --------------------------------------------------------------------------------- |
| `arrivals`   | New users per day who find the product by themselves, compared with those invited |
| `invites`    | K-factor: users that each new user brings, a week later                           |
| `leave`      | Day-1 churn: share of new users who never return, from 0 to 1                     |
| `difference` | How different users are: 0, all alike. Near 1, some never leave, others at once   |
| `activity`   | Share of days on which a user who stays is active                                 |
| `weekend`    | The same on weekends, compared with weekdays: 0.5 is half as often                |
| `sessions`   | Sessions of an active day, on average                                             |
| `moments`    | What happens, as `effect:day:days:strength`, separated by commas                  |
| `journey`    | The events of a session, in order, as `Event:next:again`, separated by commas     |

The number of users comes from `--users`: `arrivals` only sets their share among invited ones.

A **moment** starts on a `day` between 0 and 89, lasts some `days`, and has one of four effects:

| Effect      | `strength`                                                  | For example                              |
| ----------- | ----------------------------------------------------------- | ---------------------------------------- |
| `arrivals`  | Multiplies new users                                        | `arrivals:60:5:3`, a campaign            |
| `newcomers` | Multiplies the day-1 churn of those who sign up             | `newcomers:40:50:0.5`, better onboarding |
| `activity`  | Multiplies how often everyone comes                         | `activity:60:2:0`, an outage of two days |
| `leaving`   | Share of all users who leave, each day, besides usual churn | `leaving:50:5:0.05`, a price rise        |

In a **journey**, `next` is the chance of going on to the next event, and `again` the chance of doing the same one again. Your own product takes one line:

```bash
uv run seed --settings "journey=AppOpened:0.7:0,TaskCreated:0.5:0.3,TaskCompleted:0:0.4"
```

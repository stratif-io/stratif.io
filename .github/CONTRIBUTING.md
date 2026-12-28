# Contributing to stratif.io

Pull requests are welcome. For a large change, [open an issue](https://github.com/stratif-io/stratif.io/issues) or [a discussion](https://github.com/stratif-io/stratif.io/discussions) first, so that we agree on the direction before you spend time on it.

## Set up

You need [bun](https://bun.sh) and [uv](https://docs.astral.sh/uv/). They install everything else, Python included.

```bash
git clone https://github.com/stratif-io/stratif.io.git
cd stratif.io
bun install
bun run dev
```

Open http://localhost:5173. There is nothing to configure: the API creates its database, its key and some sample data in `data/`. The interface and the API reload when you change a file.

## Before you open a pull request

```bash
bun run check
```

It runs what CI runs: linters, types and tests, for the interface and the API. The tests use a real PostgreSQL, MySQL, MariaDB and ClickHouse, and an imitation of BigQuery, if Docker is running, and skip them if not.

| To run                      | Command                                                           |
| --------------------------- | ----------------------------------------------------------------- |
| One test of the interface   | `bun run --cwd apps/analytics test EventsPage`                    |
| One test of the API         | `uv run pytest -k funnel`                                         |
| The tests of one database   | `uv run pytest -k clickhouse`                                     |
| The tests of the installer  | `uv run pytest tests`                                             |
| The Docker image, as a user | `docker build -t stratifio . && scripts/smoke-image.sh stratifio` |
| The image of the demo       | See `apps/demo/test_image.py`                                     |

- Branch from `main`, and open the pull request against `main`.
- Write the test first. A bug fix starts with a test that shows the bug.
- Start commit messages with a type: `feat(paths): …`, `fix(clickhouse): …`, `docs: …`. The next version and its release notes come from them, so write them for the people who will read these notes. Add `!` when users have to do something: `feat(install)!: …`.

Git hooks check the files you commit and format them.

## Where things are

| Folder                      | What it is                                                                |
| --------------------------- | ------------------------------------------------------------------------- |
| `apps/analytics/`           | The interface: React, TypeScript, Vite                                    |
| `services/analytics/`       | The API: FastAPI. It also serves the interface once built                 |
| `services/event_simulator/` | The sample data and `uv run seed`                                         |
| `apps/demo/`                | [demo.stratif.io](https://demo.stratif.io): `bun run dev:demo`            |
| `packages/design-system/`   | Components shared by every app. `bun run dev:design` shows them           |
| `apps/docs/`                | [docs.stratif.io](https://docs.stratif.io). `bun run dev:docs` to preview |
| `apps/event-simulator/`     | An editor of simulator scenarios. `bun run dev:simulator`                 |

## Add a question, or a tool

- **A question** is one Python file in `services/analytics/analyses/standard/`: its words, its query and its answer. The interface makes its page.
- **A tool whose tables we know**, as Umami, is one Python file in `services/analytics/discovery/known/`. Whoever connects its database has nothing to set up.

[CLAUDE.md](../CLAUDE.md) says what goes in each.

## Releases

Each pull request has its own copy of the demo, `https://demo-<number>.pr.stratif.io`: a comment gives the link. It follows the commits, and leaves when the pull request is closed. Only the maintainers can open it, and a pull request from a fork has none.

Merging into `main` puts the demo on staging, https://demo.stg.stratif.io. Nothing changes for users.

Once a month, Dependabot opens a pull request with the minor and patch updates. It merges by itself when the tests pass. If they fail, or if it is behind `main`, it waits for you.

[Promote](https://github.com/stratif-io/stratif.io/actions/workflows/promote.yml) puts in production what staging runs: the demo, a new version of stratif.io and its documentation. Press "Run workflow", or run `gh workflow run promote.yml`. The number and the notes of the version are computed from the commits, see `cliff.toml`. To see them before:

```bash
uvx git-cliff@2.14.2 --unreleased --bump
```

If a step fails, fix the cause and promote again. To go back, promote with the version to bring back, such as `v0.42.0`.

# stratif.io OSS

> **NEVER commit directly to `main`.** All changes go through a branch and a PR to `main`. No exceptions.

stratif.io is a self-hosted product analytics dashboard that queries your data warehouse directly: DuckDB, SQLite, PostgreSQL, MySQL, MariaDB, ClickHouse, Snowflake, BigQuery or Databricks. React/TypeScript frontend, Python/FastAPI backend, one process in production.

## Principles

The project was once too heavy to maintain. Keep it light:

- **It starts with one command and no configuration.** A new setting needs a default that works.
- **One way to do each thing.** The installer, the Docker image and `bun run dev` all start `python -m services.analytics`. CI runs the scripts you run.
- **One image, one process, one version number.** The version is the git tag. No package is published, no version is written in a file.
- **Nothing unused.** `knip` fails on unused frontend code and dependencies. Do not keep code "for later".

## Commands

```bash
bun install           # once. uv installs Python and its packages by itself
bun run dev           # API on :8000 and interface on :5173, both reload
bun run check         # everything CI runs on the code. Before every push
bun run build         # the interface, into apps/analytics/dist

bun run --cwd apps/analytics test Sidebar     # one frontend test, watched
uv run pytest -k funnel                       # one backend test
uv run pytest tests                           # the installer, for real (~1 min)
uv run pytest services/analytics/tests/engines --generate-golden   # after a wanted change of numbers

bun run dev:demo      # demo.stratif.io, :5175
bun run dev:design    # catalogue of components, :5174
bun run dev:docs      # documentation
bun run dev:simulator # editor of simulator scenarios, :5180
uv run seed --list    # fill your own database, see services/event_simulator/README.md
```

## Layout

```
apps/analytics/frontend/    The interface
  pages.ts                  Every page. The demo reuses this list
  features/<feature>/       Page, components/ and hooks/ of one feature
  components/, hooks/, lib/, stores/, types/
packages/design-system/     Components without business logic, used from their source: no build
services/analytics/         The API
  __main__.py               The only way it starts
  config.py                 Every setting (STRATIFIO_*)
  api/                      Routes
  services/                 SQL builders, cache, connection pool, encryption
  backends/<engine>/        Everything specific to a database engine
  discovery/                Finds the events of a database. `known/`: the tools we know
  analyses/standard/        One file per question: its words, its query, its answer
  breaks/                   Finds what goes wrong, without a question. `search.py` first
  product_db/               Connections and settings, in SQLite or PostgreSQL
  tests/engines/            The same questions to every engine, see its README
services/event_simulator/   Sample data and `uv run seed`
apps/demo/                  demo.stratif.io: the image that people install, sealed, and its deployment
apps/docs/                  docs.stratif.io
apps/design-docs/           Catalogue of the design system
apps/event-simulator/       Editor of simulator scenarios, not released
install.sh, Dockerfile, docker-compose.yml
```

## Rules

**Frontend**

- Data comes from TanStack Query hooks in `features/*/hooks/`, which call `lib/api/queries.ts`. Never `fetch` in a component.
- State shared by pages (dates, connection, filters, theme) is in the Zustand store, `stores/app-store.ts`.
- Every new reusable component goes to the design system, and to its catalogue (`apps/design-docs/src/sections/`). Import it from `@stratif-io/design-system`, the rest of the app with `@/`.
- The app must work over plain HTTP on a local network, where browsers hide some functions: use `randomId()` and `copyText()`.
- What only the demo needs belongs to `apps/demo/`. `DashboardLayout` takes what it adds or leaves out.

**Backend**

- What differs between engines belongs to `backends/<engine>/`. Never write `if dialect == "..."` elsewhere: older code does, move it when you touch it.
- A route that queries a warehouse is a plain `def`: FastAPI runs it in a thread. In an `async def`, one slow warehouse would stop everyone.
- Values go to the warehouse as query parameters, never inside the SQL text.
- stratif.io only reads the warehouse. The one exception is the seeder, which only touches tables named `stratifio_*`.
- Credentials are encrypted with Fernet (`services/crypto.py`). Never log them, nor the key.

**Tests**

- Write the failing test first, run it, read why it fails, then write the code.
- A change to a query needs a test in `services/analytics/tests/engines/`.

**Commits** follow `type(scope): description`. `feat`, `fix` and `perf` become the release notes: write them for users. Add `!` when they have to do something.

## Adding an analysis

One file in `services/analytics/analyses/standard/`, that ends with `ANALYSIS = Analysis(...)`: the section of the menu that has it, the question and its words, the steps of its query and its last SELECT, the people behind each of its numbers, the sentence that answers with its table, and the figure that draws it (`analysis.py` says what each one expects). Its page, its entry in the menu, its table, its SQL and its address in the API are made from it, a click on a number opens the thread of its people, and `test_every_analysis.py` compares its answer on every engine. `habits.py` is the shortest one to start from. Then say what it does in `apps/docs/src/content/docs/analytics/more-questions.md`.

A page of its own, as below, is for what a figure cannot draw.

## Adding a tool that we know

One file in `services/analytics/discovery/known/`, that ends with `TOOL = Tool(...)`: the tables that prove that it is there, and the function that writes the query of its events. Nothing else has to know that it exists.

- A shop, a forum, a CRM: one line for each thing that people do, with its table, its person and its date. `discovery/acts.py` says how to write them, and does the rest. `discourse.py` is the shortest one to start from.
- A tool that tracks pages has a query of its own, as `umami.py`. What it cannot know, it asks, always with a first answer.

Its test in `services/analytics/tests/engines/known/` creates the tables as the code of the tool does, and says how many people did what. Then say what it finds in `apps/docs/src/content/docs/analytics/connecting-a-warehouse.md`.

## Adding a page

1. `features/<feature>/<Feature>Page.tsx`, with its hooks in `hooks/`
2. One line in `pages.ts`, one in the right section of `components/layout/Sidebar.tsx`
3. The query in `lib/api/queries.ts`, its types in `types/index.ts`
4. The route in `services/analytics/api/`, registered in `services/analytics/main.py`. The page **API** is made from what it says of itself: its docstring, its section, what each parameter is, a type for what it answers. `test_reference.py` finds what is missing

## Releases

A pull request has a preview of the demo, https://demo-<number>.pr.stratif.io. Merging into `main` deploys the demo to staging, https://demo.stg.stratif.io (`ci.yml`). The `Promote` workflow then puts in production what staging runs, without building it again: the demo, a version of stratif.io if there is something new, the documentation. The version is computed from the commits (`cliff.toml`). Every step can run again, and giving it an older version goes back.

`Published version` installs what users get, after each promotion and every Monday.

## Security

There is no login: the server listens on `127.0.0.1` unless told otherwise, and sharing it is documented with a proxy that authenticates. Never make `0.0.0.0` a default outside of a container.

Never commit `.env`, `data/` or `connections.yaml`.

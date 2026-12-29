<p>
  <a href="https://stratif.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.webp" />
      <img src="docs/banner-light.webp" alt="stratif.io: product analytics on your warehouse" width="100%" />
    </picture>
  </a>
</p>

**Open source and self-hosted.** stratif.io reads the events already in your tables, and answers in plain words, with a chart and its query. Nothing to send, nothing to copy.

[**Live demo**](https://demo.stratif.io) &nbsp;·&nbsp; [Film, one minute](https://stratif.io/#film) &nbsp;·&nbsp; [Documentation](https://docs.stratif.io) &nbsp;·&nbsp; [Website](https://stratif.io)

<p>
  <a href="https://stratif.io/#film">
    <picture>
      <source media="(prefers-color-scheme: dark) and (prefers-reduced-motion: no-preference)" type="image/avif" srcset="docs/demo-dark.avif" />
      <source media="(prefers-color-scheme: dark)" srcset="docs/demo-dark.webp" />
      <source media="(prefers-reduced-motion: no-preference)" type="image/avif" srcset="docs/demo-light.avif" />
      <img src="docs/demo-light.webp" alt="stratif.io at work. Of the people who signed up and did not create a project, 45% were on Mobile. A funnel in rings shows how far each device goes, then a hundred beads show who came back. Then the query and the table come out from under a chart." width="100%" />
    </picture>
  </a>
</p>

<sub>The real app, on the invented events of a project tool: 13,465 people and 698,040 events in one year.</sub>

## Start

```bash
curl -fsSL https://stratif.io/install.sh | sh
```

Or with Docker:

```bash
docker run -p 127.0.0.1:6870:8000 -v stratifio:/data ghcr.io/stratif-io/stratif.io
```

Open **http://localhost:6870**. A sample store is there to explore, with 12,000 people and 250,000 events. No account, and nothing to configure.

The script runs on Linux, and on macOS 14 or later. [The installation guide](https://docs.stratif.io/analytics/installation/) says how to update it, back it up, and share it with a team.

## Ask your events

Each page is [a question in plain words](https://docs.stratif.io/analytics/asking-a-question/). Click a word to change it, and the answer follows.

<p>
  <a href="https://docs.stratif.io/analytics/trends/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/trends-dark.webp" /><img src="docs/trends-light.webp" alt="What is growing? 308,677 events, 56% more than in the 13 weeks before: a curve for all of them, and a row of rings for each plan." width="406" /></picture></a>&emsp;
  <a href="https://docs.stratif.io/analytics/funnel/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/funnel-dark.webp" /><img src="docs/funnel-light.webp" alt="Where do people stop? 2,521 of the 4,032 people who created a project had not invited a teammate yet." width="406" /></picture></a>
</p>

<p>
  <a href="https://docs.stratif.io/analytics/retention/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/retention-dark.webp" /><img src="docs/retention-light.webp" alt="Do they come back? People who arrived since November 2 come back more: 45% of them four weeks later, against 31% before." width="406" /></picture></a>&emsp;
  <a href="https://docs.stratif.io/analytics/paths/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/paths-dark.webp" /><img src="docs/paths-light.webp" alt="How do they upgrade? 196 of 198 people go through an invite between signing up and paying." width="406" /></picture></a>
</p>

<p>
  <a href="https://docs.stratif.io/analytics/people/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/people-dark.webp" /><img src="docs/people-light.webp" alt="Who are they? What one person did, visit after visit, then event after event." width="406" /></picture></a>&emsp;
  <a href="https://docs.stratif.io/analytics/sql/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/sql-dark.webp" /><img src="docs/sql-light.webp" alt="Can I trust this number? The query behind the chart, where each word of the question has its place." width="406" /></picture></a>
</p>

The guide has a page for each: [trends](https://docs.stratif.io/analytics/trends/), [funnels](https://docs.stratif.io/analytics/funnel/), [retention](https://docs.stratif.io/analytics/retention/), [paths](https://docs.stratif.io/analytics/paths/), [people](https://docs.stratif.io/analytics/people/) and [SQL](https://docs.stratif.io/analytics/sql/). [Seven more](https://docs.stratif.io/analytics/more-questions/) say where people come from, how much they do, at what time, how long they take, how often they come, who leaves, and what goes with a purchase. There is also an [overview](https://docs.stratif.io/analytics/overview/) of your main numbers, your [raw events](https://docs.stratif.io/analytics/events/), and [pivot tables](https://docs.stratif.io/analytics/pivot/).

A program can ask too. [The API](https://docs.stratif.io/analytics/api/) gives the same numbers in JSON, and any chart can write its own question in curl, Python or JavaScript.

## Connect your database

**DuckDB, SQLite, PostgreSQL, MySQL, MariaDB, ClickHouse, Snowflake, BigQuery or Databricks.** stratif.io looks for your events by itself, and shows what it found before it uses it.

- **Umami, Matomo, Google Analytics 4 in BigQuery, Odoo, WooCommerce, PrestaShop, Magento, Medusa, Discourse, Segment or RudderStack**: it knows their tables, and the setup is ready
- **The database of your own product**: it finds who the people are, and each date that says what they did, such as `orders.paid_at`. You correct what is wrong
- **One table of events, or a query of yours**: all it takes is who, what and when

| user_id        | event_name    | timestamp           | plan     |
| -------------- | ------------- | ------------------- | -------- |
| prescott.pearl | Uploaded file | 2026-12-13 23:55:51 | Team     |
| miles_ellison  | Shared report | 2026-12-13 23:51:30 | Business |
| naoki_okada    | Shared report | 2026-12-13 23:48:21 | Team     |

No AI is needed. stratif.io writes nothing to your database by itself, but its SQL page runs what you type: give it a user who can only read. The credentials are encrypted, and stay on your machine. [How to connect each database](https://docs.stratif.io/analytics/connecting-a-warehouse/)

## Is it for you?

**Yes, if**

- the events of your product are already in a SQL database, and you want them to stay there
- you want to read the query behind a number before you trust it
- you can run one command, or one container, on a machine of your own

**Not yet, if you need**

- something that collects events, session replay or feature flags: [PostHog](https://posthog.com) does all three
- A/B tests: [GrowthBook](https://www.growthbook.io) runs them on your warehouse
- accounts and roles: stratif.io has no login, so [share it behind your VPN or your proxy](https://docs.stratif.io/analytics/installation/#open-it-to-others)

It replaces Mixpanel or Amplitude for trends, funnels, retention and paths, on events that you already store. Not for the rest.

## What is warehouse-native analytics?

A category of tools that run product analysis (funnels, retention, paths) directly on the events already in your data warehouse. No ingestion pipeline, no SDK, and no second copy of your data in someone else's cloud.

## Take part

- Something is broken, or missing? [Open an issue](https://github.com/stratif-io/stratif.io/issues/new/choose)
- A question, or an idea? [Start a discussion](https://github.com/stratif-io/stratif.io/discussions)
- Code? [The guide for contributors](.github/CONTRIBUTING.md) takes you from a clone to a running app in two commands

And if stratif.io is useful to you, a star helps others find it.

[Apache 2.0](LICENSE) © Carlo Abi Chahine. Built with [React](https://react.dev), [FastAPI](https://fastapi.tiangolo.com), [DuckDB](https://duckdb.org), [Radix UI](https://www.radix-ui.com), [TanStack Query](https://tanstack.com/query), [CodeMirror](https://codemirror.net) and [Tailwind CSS](https://tailwindcss.com).

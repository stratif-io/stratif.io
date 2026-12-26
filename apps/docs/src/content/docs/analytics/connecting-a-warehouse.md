---
title: Connect stratif.io to your data warehouse
description: Point stratif.io at DuckDB, SQLite, PostgreSQL, ClickHouse, Snowflake or Databricks. It finds the events in your tables by itself, and knows those of Umami, Segment and RudderStack.
---

stratif.io looks for your events in the database where they already are, and asks you what it cannot know. You do it once, in the app:

1. Click the name of the connection, at the foot of the menu, then **Manage connections**.
2. Click **Add connection**.
3. Give the credentials, then choose **Use this setup** when the events look right. The pages open. The two other steps, the field map and the advanced options, are there for what you want to change.

To change something later, choose **Setup** in the menu, in the section **Data**.

stratif.io only reads your data. Give it a database user that has no other right. The credentials are stored encrypted, on your own server.

## Credentials

Choose the **Database type**, name the connection, and fill in what this database asks for. **Create connection** saves it and tests it.

### DuckDB

- **File path**: the absolute path of your `.duckdb` file, on the computer that runs stratif.io, such as `/data/analytics.duckdb`

With Docker, the file must be in the container: mount its folder with `--volume`.

A file created by DuckDB 2 uses a format that stratif.io does not read yet. Copy it to the previous one, in DuckDB 2:

```sql
ATTACH 'analytics.duckdb' AS source (READ_ONLY);
ATTACH 'analytics-v1.duckdb' AS copy (STORAGE_VERSION 'v1.5.0');
COPY FROM DATABASE source TO copy;
```

### SQLite

- **File path**: the absolute path of your file, on the computer that runs stratif.io. With Docker, mount its folder with `--volume`

### PostgreSQL

- **Host** and **Port**, `5432` by default
- **Database**
- **User** and **Password**

PostgreSQL 12 or later. The user needs `SELECT` on the tables that hold your events. stratif.io keeps four connections open at most.

### ClickHouse

- **Host** and **Port**, `8443` by default
- **Database**
- **User** and **Password**

stratif.io uses the HTTP interface, not the native protocol. The port is `8443` with TLS, as on ClickHouse Cloud. On a server without TLS, use `8123` and untick **Use TLS (secure)**.

### Snowflake

- **Account**, such as `myorg-account123`. The address that your browser shows in Snowflake works too
- **User**
- **Password or token**, or **Private key**
- **Warehouse**, **Database** and **Schema**
- **Role**, if the usual one of the user is not the right one

Snowflake stops taking a password alone, except in a trial account. An access token goes in the same field: **Governance & security → Users & roles → the user → Generate new token**. It lives 15 days, or up to a year if you ask, and Snowflake only takes it from a user who has a [network policy](https://docs.snowflake.com/en/user-guide/programmatic-access-tokens).

A private key has no such limits. Make one, on your computer:

```bash
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out rsa_key.p8 -nocrypt
openssl rsa -in rsa_key.p8 -pubout -out rsa_key.pub
```

Then give its public half to a user who can only read, in Snowflake:

```sql
CREATE ROLE stratifio;
GRANT USAGE ON WAREHOUSE compute_wh TO ROLE stratifio;
GRANT USAGE ON DATABASE analytics TO ROLE stratifio;
GRANT USAGE ON SCHEMA analytics.public TO ROLE stratifio;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics.public TO ROLE stratifio;

CREATE USER stratifio
  TYPE = SERVICE
  DEFAULT_ROLE = stratifio
  RSA_PUBLIC_KEY = 'MIIBIjANBgkq…'; -- rsa_key.pub, without its first and its last line
GRANT ROLE stratifio TO USER stratifio;
```

In stratif.io, paste the whole of `rsa_key.p8` in **Private key**.

### Databricks

- **Workspace host**, such as `dbc-1234abcd-5678.cloud.databricks.com`, and **HTTP path**, such as `/sql/1.0/warehouses/abc123`. Both are in **SQL Warehouses → your warehouse → Connection details**
- **Access token**, or the **Client ID** and the **Client secret** of a service principal
- **Catalog** and **Schema**, if the usual ones of the workspace are not the right ones. The search stays in this catalog

An access token acts for one person: **Settings → Developer → Access tokens**. The type **BI Tools** can only read. Say how long it lives, a year at most: without an answer, it is 14 days.

A service principal is a user for a program. Its secrets are in **Settings → Identity and access → Service principals**, and it needs the right to use the warehouse and to read the tables.

A warehouse stops when nobody uses it. A serverless one starts again in a few seconds, the others in about four minutes: the test of the connection, or the first page, can ask you to try again a little later. The real-time warehouses of Lakehouse//RT need another driver, which stratif.io does not have.

:::note
Snowflake and Databricks are made from their documentation, and tried on imitations of them: [tell us](https://github.com/stratif-io/stratif.io/issues/new/choose) what is different on yours.

On both, the days start at midnight UTC and the weeks on Monday, whatever the settings of the account. The warehouse only works when somebody opens a page, or changes the setup.
:::

## Events

![The events that were found in the database of a gym, and the questions that the search asks](/screenshots/search.webp)

stratif.io reads the names of your tables, their columns and their first rows, and proposes a setup. This is done by rules, without any AI: nothing leaves your server, and nothing is written in your database.

The page then shows what this setup gives: how many events and people, the most common events, and what each one says. **Use this setup** keeps it, and opens the pages.

### The tools that it knows

Their tables are the same everywhere, so the setup is ready to use. You can still change it: which website, what counts, what a page view is called.

| Tool                         | What it finds                                                                                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Umami**                    | The page views and the events of one website, in PostgreSQL or ClickHouse. Made with version 3.5                                                                                                                      |
| **Segment**, **RudderStack** | The table of each event, the page views and the screens, put together. Made from the documentation of RudderStack: [tell us](https://github.com/stratif-io/stratif.io/issues/new/choose) if your tables are different |

:::note
Umami gives everybody a new identity each month, unless your site calls `umami.identify()`. Nobody can be seen coming back a month later: ask about days or weeks.

One website of Umami can have several addresses, such as `example.com` and `app.example.com`. The page says which ones: add a filter on the hostname to see only one of them.

Umami itself only counts the visitors who have a page view. stratif.io also counts those who sent an event without one. Untick **Events that the site sends** to find the same number.
:::

### Any other database

It looks for the people first, such as `customers` or `user_id`. Then each date that leads to one of them is something that they did: `orders.paid_at` is the event "order paid", even when there are two tables between the order and the customer. A table that names its events gives them all. What is known of somebody can be in a second table, such as `candidates` or `user_profiles`: it is then known of everything that they do.

This is a guess, so everything is asked. Each question has a first answer, and you change what is wrong:

- **Who are the people?** It can be another table, when a database has customers and employees.
- **What do they do?** Untick what a program does by itself, or what happens to people without them.
- **Who does not count?** The staff, the tests, or somebody who does more than everybody else.

The search reads whole tables to count what they hold. On a very large warehouse, it can take a while.

### By hand

**Choose a table** when one table has it all: one row for each event, and three columns, whatever they are called.

| What             | For example               | Type          |
| ---------------- | ------------------------- | ------------- |
| Who did it       | `user_id`, `customer_id`  | text          |
| What they did    | `event_name`, `action`    | text          |
| When they did it | `timestamp`, `created_at` | date and time |

Everything else that your events say, such as the country, the device or the plan, can be in columns of its own, or inside a JSON column such as `properties` or `traits`.

**Write a query**, or **Edit the query** that the search found, for everything else. It gives the columns `user_id`, `timestamp` and `event_name`, and every other column says something about the event:

```sql
SELECT
  customer_id AS user_id,
  paid_at     AS timestamp,
  'order paid' AS event_name,
  amount
FROM orders
WHERE paid_at IS NOT NULL
```

Every page then asks its question to this query, as if it were a table.

## Field map

![The field map: which column holds what](/screenshots/connection.webp)

This is where you say which column holds what. **Detect from schema** reads the names of your columns. It adds the properties that it finds, and proposes a column for each field, which you accept or not.

### Required fields

| Field          | What it holds                    | Names that are recognized                     |
| -------------- | -------------------------------- | --------------------------------------------- |
| **User ID**    | The same person has the same one | `user_id`, `account_id`, `customer_id`, `uid` |
| **Event name** | What they did                    | `event_name`, `event`, `action`, `event_type` |
| **Timestamp**  | When they did it                 | `timestamp`, `ts`, `created_at`, `event_time` |

### Event properties

These are the words that a question can use: "in France", "on mobile", "by plan". Each one has:

- **Name**: how the questions call it
- **Column**: where it is. For something inside a JSON column, write its path, such as `traits.plan`
- **Type**: text, number, yes or no, date. A `number` can be summed and averaged, in the [trends](/analytics/trends/) and the [pivot](/analytics/pivot/)
- **Category**: the group where the menus show it. It comes from the name, and you can change it
- **Filter**: the first two that are on end every question, as in "in **all countries**, on **all devices**". All the others are one click away, behind the **+**

The name also gives the flags and the logos. When it says `country`, `browser`, `os`, `device`, `referrer` or `source`, its values have their icon on every page: `FR` and `France` have the same flag, and `google.com` has its logo.

### User identity

The e-mail, the name, the date of birth and the phone, if your events have them. No page shows them. They can only be used as filters.

## Advanced options

Nothing to do here, unless one of the usual values does not suit you. They are kept for each connection.

| Setting                    | Usual value | What it changes                                                                                                                                                                          |
| -------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Visit timeout**          | 30 minutes  | A visit ends when nothing happens for longer than this. It changes the visits of the [overview](/analytics/overview/), of [paths](/analytics/paths/) and of [people](/analytics/people/) |
| **Resurrection window**    | 30 days     | In the overview, **Back after a break** counts the people who did nothing in this many days before the period                                                                            |
| **Power user threshold**   | 4 days      | In the overview, **Power users** came on at least this many different days of the period                                                                                                 |
| **Query timeout**          | 10 seconds  | How long the overview waits for an answer, from 1 to 600 seconds. The query itself goes on in your warehouse                                                                             |
| **Max concurrent queries** | 5           | How many queries one open tab sends to your warehouse at once, from 1 to 50. The others wait for their turn                                                                              |

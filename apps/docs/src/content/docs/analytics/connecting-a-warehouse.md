---
title: Connect stratif.io to your data warehouse
description: Point stratif.io at DuckDB, SQLite, PostgreSQL, MySQL, MariaDB, ClickHouse, Snowflake, BigQuery or Databricks. It finds the events in your tables by itself, and knows those of Umami, Matomo, Google Analytics 4, Odoo, WooCommerce, PrestaShop, Magento and others.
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

PostgreSQL 12 or later. The user needs `SELECT` on the tables that hold your events. To create one that can only read, and whose queries stop after a minute:

```sql
CREATE ROLE stratifio_reader LOGIN PASSWORD 'a long password';
GRANT USAGE ON SCHEMA public TO stratifio_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO stratifio_reader;
ALTER ROLE stratifio_reader SET statement_timeout = '60s';
```

When your dates have a time zone (`timestamptz`), the pages show them in the one of this user. It is the one of the server, often UTC, unless you choose:

```sql
ALTER ROLE stratifio_reader SET timezone = 'Europe/Paris';
```

stratif.io keeps four connections open at most. In `pg_stat_activity`, their `application_name` is `stratif.io`.

### MySQL and MariaDB

- **Host** and **Port**, `3306` by default
- **Database**. stratif.io only looks at this one, even when the server has others
- **User** and **Password**

MySQL 8.0.17 or later, or MariaDB 10.2 or later. It is tested with MySQL 8.4 and MariaDB 11.4. The user needs `SELECT` on the tables that hold your events. stratif.io keeps four connections open at most.

A `DATETIME` says nothing of its time zone, so it is read as it was written. A `TIMESTAMP` is read in UTC.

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

### BigQuery

- **Project**: the one that pays for the questions, such as `my-project-123456`
- **Dataset**: the one that has your events, such as `analytics_123456789`. If it is in another project, write both: `other-project.analytics_123456789`. The queries run where this dataset is, such as in the European Union
- **Service account key (JSON)**: everything that is in the file of the key
- **Limit per query (GB)**: `25` by default. A query that would read more does not run, and costs nothing

To make the key, in the Google Cloud console:

1. In **IAM & Admin → Service Accounts**, create an account for stratif.io, with the role **BigQuery Job User** on the project. It can then ask questions.
2. In **BigQuery**, open the dataset, choose **Share → Manage permissions → Add principal**, and give this account the role **BigQuery Data Viewer**. It can then read this dataset, and no other.
3. In the tab **Keys** of the account, choose **Add key → Create new key → JSON**.

With a key, stratif.io only asks Google for the right to read, even for an account that can do more. Without a key, it takes [the account of the server that runs it](https://docs.cloud.google.com/docs/authentication/application-default-credentials): give it these two roles, and no other. Everybody who opens stratif.io can then connect what this account can read.

BigQuery is made from its documentation, and tried on an imitation of it: [tell us](https://github.com/stratif-io/stratif.io/issues/new/choose) what is different on yours. The days start at midnight UTC and the weeks on Monday, whatever the settings of the project.

#### What it costs

Google bills [what each query reads](https://cloud.google.com/bigquery/pricing): $6.25 for a TiB, after a first one that is free each month. stratif.io only asks for the columns and the days that a question needs, and keeps each answer for up to ten minutes. How your table is cut decides whether BigQuery can leave out the other days:

- **By the day of the event.** This is the best one: a question reads its days, and nothing else.
- **One table for each day**, such as `events_20260131`, as Google Analytics does. stratif.io shows them as a single one, `events_*`, and reads those of the question. Google counts at least 10 MB for each table, so a question about a month is 300 MB, even for a small site.
- **By the day of the loading**, as Segment and RudderStack do. stratif.io knows it for their tables. In your own query, write `@first_day` in the place of the first day of the question, and `@last_day` for the last one. They leave a day of margin.

```sql
SELECT user_id, timestamp, event AS event_name
FROM tracks
WHERE _PARTITIONTIME >= @first_day
```

Some questions need more days than those that you see. The app starts with the days of the last two years and the events of the last twelve months, to give you the choice. **Cohorts**, **Sources**, **Lifecycle** and the page of a person read everything, and so do the measures **New people**, **Returning people** and **Back after a break**: they need what somebody did before. To set a limit for the whole day, create a [custom quota](https://docs.cloud.google.com/bigquery/docs/custom-quotas) in Google Cloud.

So the export of Google Analytics is worth a change. With a table for each day, and a year of them, opening the Overview reads at least 20 GB, even for a small site: the free TiB is 50 times that. Let BigQuery copy them every night into one table that is cut by day, where the 10 MB are for the whole question. Choose **Edit the query** to see the query that stratif.io found, and make a [scheduled query](https://docs.cloud.google.com/bigquery/docs/scheduling-queries) of it, with your first day in the place of `@first_day` and `CURRENT_DATE()` in the place of `@last_day`:

```sql
CREATE OR REPLACE TABLE reports.events
PARTITION BY DATE(timestamp) CLUSTER BY event_name AS
SELECT …
```

Then connect the dataset of this table, here `reports`.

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

The page then shows what this setup gives: how many events and people, the most common events, and what each one says. **Use this setup** keeps it, and opens the overview on the whole history. With more than five million events, it starts with the last months only, so that the first answer does not take long.

### The tools that it knows

Their tables are the same everywhere, so the setup is ready to use. You can still change it: which website, what counts, what a page view is called.

| Tool                         | What it finds                                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Umami**                    | The page views and the events of one website, in PostgreSQL or ClickHouse, or in MySQL until Umami 2. Made with version 3.5                                                                   |
| **Matomo**                   | The page views, the events, the goals and the orders of one website. Made from the code of Matomo 5                                                                                           |
| **Google Analytics 4**       | The page views, the screens and the events, in its [export to BigQuery](https://support.google.com/analytics/answer/9823238) or in the one of Firebase. Made from the documentation of Google |
| **Odoo**                     | What visitors see on the website, then carts, quotations, orders, invoices, leads, sales at the counter and events: the applications that you installed. Made from the code of Odoo 18        |
| **WooCommerce**              | When an order is created, paid, completed or refunded, and when a customer opens an account. Made from the code of WooCommerce                                                                |
| **PrestaShop**               | Visits, carts, orders until they are shipped, refunds and returns. Made from the code of PrestaShop 8.2                                                                                       |
| **Magento**                  | Carts, orders until they are shipped, refunds, wishes and reviews. Made from the code of Magento Open Source 2.4                                                                              |
| **Medusa**                   | Carts, and orders until they are delivered. Made from the code of Medusa 2                                                                                                                    |
| **Discourse**                | The days when members come, their topics, their replies and their likes. Made from the code of Discourse                                                                                      |
| **Segment**, **RudderStack** | The table of each event, the page views and the screens, put together. Made from the documentation of RudderStack                                                                             |

Only Umami was tried on a real installation. For the others, [tell us](https://github.com/stratif-io/stratif.io/issues/new/choose) if your tables are different.

:::note
Umami gives everybody a new identity each month, unless your site calls `umami.identify()`. Nobody can be seen coming back a month later: ask about days or weeks.

One website of Umami can have several addresses, such as `example.com` and `app.example.com`. The page says which ones: add a filter on the hostname to see only one of them. Going from one to the other does not count as a referrer.

Umami itself only counts the visitors who have a page view. stratif.io also counts those who sent an event without one. Untick **Events that the site sends** to find the same number.
:::

:::note
Google Analytics shows other numbers in its reports. It [guesses](https://support.google.com/analytics/answer/9976101) what people who refuse the cookies do, and stratif.io leaves them out. Its days are those of your time zone, and ours are in UTC.

A person is a browser or a phone, unless your site [tells Google who signs in](https://developers.google.com/analytics/devguides/collection/ga4/user-id).

On a small site, the bill comes from the number of days, and not from the number of visits: read [what it costs](#what-it-costs).
:::

### Any other database

It looks for the people first, such as `customers` or `user_id`. Then each date that leads to one of them is something that they did: `orders.paid_at` is the event "order paid", even when there are two tables between the order and the customer. A table that names its events gives them all. What is known of somebody can be in a second table, such as `candidates` or `user_profiles`: it is then known of everything that they do.

This is a guess, so everything is asked. Each question has a first answer, and you change what is wrong:

- **Who are the people?** It can be another table, when a database has customers and employees.
- **What do they do?** Untick what a program does by itself, or what happens to people without them.
- **Who does not count?** The staff, the tests, or somebody who does more than everybody else. Only the small groups are ticked for you: in a tool for teams, the admins are those who pay.

The search reads whole tables to count what they hold. On a very large warehouse, it can take a while. On BigQuery, the first rows of each table are read for free, and the rest stops at the limit of the connection.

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

Every page then asks its question to this query, as if it were a table. When you change it later, your properties stay as long as the query still gives them, and the page says which ones you would lose.

## Field map

![The field map: which column holds what](/screenshots/connection.webp)

This is where you say which column holds what. **Detect from schema** reads the names of your columns. It adds the properties that it finds, and proposes a column for each field, which you accept or not.

The lists offer the columns that your events have, and no other. When one of them goes away later, the pages repeat what your warehouse says of it, and the field map shows where it was used.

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
- **Category**: the group where the menus show it. It comes from the name, and you can change it. The [overview](/analytics/overview/#when-a-source-stops) watches those in **Marketing**: they say where people come from
- **Filter**: the first two that are on end every question, as in "in **all countries**, on **all devices**". All the others are one click away, behind the **+**

The name also gives the flags and the logos. When it says `country`, `browser`, `os`, `device`, `referrer` or `source`, its values have their icon on every page: `FR` and `France` have the same flag, and `google.com` has its logo.

### User identity

The e-mail, the name, the date of birth and the phone, if your events have them. No page shows them. They can only be used as filters.

## Advanced options

Nothing to do here, unless one of the usual values does not suit you. They are kept for each connection.

| Setting                    | Usual value | What it changes                                                                                                                                                                          |
| -------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Visit timeout**          | 30 minutes  | A visit ends when nothing happens for longer than this. It changes the visits of the [overview](/analytics/overview/), of [paths](/analytics/paths/) and of [people](/analytics/people/) |
| **Resurrection window**    | 30 days     | In the overview, **Back after a break** counts the people who did nothing in this many days before the period. In [Loyalty](/analytics/loyalty/), people are gone after them             |
| **Power user threshold**   | 4 days      | In the overview, **Power users** came on at least this many different days of the period                                                                                                 |
| **Query timeout**          | 10 seconds  | How long the overview waits for an answer, from 1 to 600 seconds. The query itself goes on in your warehouse                                                                             |
| **Max concurrent queries** | 5           | How many queries one open tab sends to your warehouse at once, from 1 to 50. The others wait for their turn                                                                              |

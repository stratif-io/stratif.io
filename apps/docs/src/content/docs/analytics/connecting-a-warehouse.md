---
title: Connect stratif.io to your data warehouse
description: Point stratif.io at DuckDB, SQLite, PostgreSQL, ClickHouse, Snowflake or Databricks. It needs one table with a row per event, that says who did what, and when.
---

stratif.io asks its questions to the table where your events already are. You connect it once, in the app:

1. Click the name of the connection, at the foot of the menu, then **Manage connections**.
2. Click **Add connection**.
3. Follow the four steps: the credentials, the table, the field map, and the advanced options if the usual ones do not suit you.

stratif.io only reads your data. Give it a database user that has no other right. The credentials are stored encrypted, on your own server.

## What the table needs

One row for each event, and three columns, whatever they are called:

| What             | For example               | Type          |
| ---------------- | ------------------------- | ------------- |
| Who did it       | `user_id`, `customer_id`  | text          |
| What they did    | `event_name`, `action`    | text          |
| When they did it | `timestamp`, `created_at` | date and time |

Everything else that your events say, such as the country, the device or the plan, can be in columns of its own, or inside a JSON column such as `properties` or `traits`.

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

The user needs `SELECT` on your events table.

### ClickHouse

- **Host** and **Port**, `8443` by default
- **Database**
- **User** and **Password**

stratif.io uses the HTTP interface, not the native protocol. The port is `8443` with TLS, as on ClickHouse Cloud. On a server without TLS, use `8123` and untick **Use TLS (secure)**.

### Snowflake

- **Account**, such as `xy12345.us-east-1`. To find yours, go to **Admin → Accounts** in Snowflake and copy the account locator
- **User** and **Password**
- **Warehouse**, **Database** and **Schema**
- **Role**, if the usual one of the user is not the right one

### Databricks

- **Workspace host**, such as `adb-1234567890.12.azuredatabricks.net`
- **HTTP path**, such as `/sql/1.0/warehouses/abc123`. To find yours, go to **SQL Warehouses → your warehouse → Connection Details** in Databricks
- **Access token**, a personal one

A warehouse that was asleep needs up to a minute to answer the first test.

## Table

Open a schema, or search a table by its name. Choose the one that holds the events, then click **Confirm table**.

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

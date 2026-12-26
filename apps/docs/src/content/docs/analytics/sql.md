---
title: Run SQL on your data warehouse
description: Write SQL on your own data warehouse from stratif.io. Start from the query behind any chart, change it, and run it again.
---

SQL is for the questions that no sentence asks. You write the query, and your warehouse runs it as it is.

![SQL: a query on the events table and what it found](/screenshots/sql.webp)

## Start from a chart

On any page, choose **SQL** next to the answer, then **Open in SQL**. The query behind the chart is ready to be changed.

When you come from the menu, the page suggests a first query: every event of the period, with how many times it happened and how many people did it.

## Write your own

- `events` is your events table, whatever its real name. It has the columns `user_id`, `event_name` and `timestamp`, and your own.
- Any other table of the warehouse works too. They are listed on the left with their columns: click a name to write it in the query.
- Write the SQL of your warehouse. Nothing translates it, so a Snowflake function works on Snowflake.

**Run**, or **Cmd + Enter** (**Ctrl + Enter** on Windows and Linux), shows the result under the query. To keep an answer light, stratif.io asks for 1,000 rows at most when your query sets no limit. Untick the box to get them all.

:::note
On DuckDB, SQLite, PostgreSQL, and BigQuery with a key, stratif.io opens your database to read it only: a query that would change a table gives an error. This is there for mistakes. What protects your data from everything else is the account that you give to the connection, and it is the only protection on ClickHouse, Snowflake and Databricks: give one that can only read.

On DuckDB, a query can also reach the files of the computer that runs stratif.io, to read a Parquet file or to write a CSV one. Keep it in mind before you [open it to others](/analytics/installation/#open-it-to-others).
:::

## Find a query again

**Last queries** has the last 20 that you ran, until you reload the page.

Everything else that stratif.io asked is in the **Query log**: click the name of the connection at the bottom of the menu. It has the queries of each page since you opened stratif.io, how long they took, and their SQL.

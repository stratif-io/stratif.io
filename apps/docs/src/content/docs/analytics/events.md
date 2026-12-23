---
title: Raw events of your data warehouse
description: Read the rows of your events table behind every chart. Filter and sort them, choose the columns, and download them as CSV or Excel.
---

Events shows the rows of your table as they are in the warehouse.

> What were the last **events** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Events: the last rows of the events table](/screenshots/events.webp)

It is the place to check that a new event arrives with the right properties, or to see what a number is made of.

The answer says how many rows match, and when the last one happened.

## Choose what you see

- Click **events** in the question to keep one event, or a few.
- **Columns** adds and removes properties. Your choice is kept in this browser, for each connection.
- Click `timestamp`, `event_name` or `user_id` at the top of the table to sort by it.
- Click a user ID to see [everything this person did](/analytics/people/).

## Download the rows

**Download** gives a CSV or an Excel file with the columns of the table, in the same order. A file has the first 1,000 rows.

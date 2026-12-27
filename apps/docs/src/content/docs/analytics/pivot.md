---
title: Pivot tables on warehouse events
description: Cross any properties of your events in a table, with several measures at once, then download it for a spreadsheet. Computed on your own warehouse.
---

A pivot crosses several properties in one table.

> How many **events and people**, with a row for each **week** and a column for each **device**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![A pivot table: weeks in rows, devices in columns](/screenshots/pivot.webp)

It is in the menu, in the section **Data**. From [Trends](/analytics/trends/), choose **Table**, then **Open as a pivot**: it keeps your question.

## Rows, columns and measures

Each of these words takes several choices:

- **the measures** are those of Trends: events, people, the average, total, smallest and largest of a number, different values
- **the rows** and **the columns** can be the date, the week, the month, the hour of the day, the day of the week, the event, the person, or any property

With two properties in rows, there is a row for each pair that exists.

Click the head of a column to sort by it. The sentence above the table then names its first row.

## Totals you can trust

The first row, **All**, is not the sum of the others. Somebody who came on a phone and on a computer is in two columns, but is still one person: stratif.io asks your warehouse for each total.

## Download it

**Download** saves the table as CSV or for Excel, in the order you see, with every row.

A table stops at 5,000 rows, 50 columns and 10,000 cells. When something is left out, the answer says so. For more, use the [SQL page](/analytics/sql/).

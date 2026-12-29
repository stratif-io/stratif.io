---
title: Asking a question
description: Every page of stratif.io is a question in plain words. Change the measure, the period or the conditions in the sentence, and read the answer, its table or its SQL.
---

Every page of stratif.io is a question in plain words, with its answer under it:

> How many **events** per **week**, **by event**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

The underlined words are the ones you can change. Click one, choose something else, and the answer follows.

![A question, the answer in one sentence, then the chart](/screenshots/asking.webp)

## The period

Click the dates to change them. You can:

- take a ready-made period, such as **Last 30 days** or **Last quarter**
- move the window over the curve of all your events, or pull its sides
- write the exact days, with hours if you need them

Or drag across a chart over time, on the Overview, in Trends or in Lifecycle: the days that you went over become the period, and are cut in smaller units when there are any. **Back**, in your browser, returns to the former period.

The first time, a page asks about the last seven days.

Days and hours are those of your warehouse, on every page. stratif.io converts nothing: when your warehouse keeps the time in UTC, "13:00" is 13:00 in UTC.

## The unit

**per week** is how the period is cut: by hour, day, week, month, quarter or year. The menu only has the units that make sense for the period, and weeks start on Monday.

The last unit is often not over: today, this week. The figure then says so, so that its end does not look like a fall.

## Conditions

A sentence ends with the first two filters of the connection: here, the country and the device. You choose them when you [connect a warehouse](/analytics/connecting-a-warehouse/#event-properties).

Click **all countries** to keep only some of them. The menu starts with the most common values of the period, and says how many people have each one. Type a part of a name to find the others: accents and capitals do not matter.

The **+** at the end of the sentence adds a condition on any other property of your events, or on the event itself. Several values of one property mean "one of these". Several conditions mean "all of these at once".

## Only some people

A question can also be about some people: "among those who **did “AddToCart” and did not do “PurchaseCompleted” afterwards**". You choose them with a [thread](/analytics/thread/), and every page then only speaks of them.

This is not a condition. **On mobile** counts what was done on a phone. Among those who **were on mobile**, you also see what the same people did on their computer.

## Your words follow you

The period, the unit, the conditions and the people stay the same from one page to the next.

They are also in the address of the page. Keep it in your bookmarks, or send it to someone who can open your stratif.io: they see the same question.

## The answer

The answer comes first, in one sentence: how much, and whether it is more than in the period before. The figure under it shows why.

When another question follows from the answer, a button asks it for you. The place where people leave a funnel, for example, leads to the [paths](/analytics/paths/) they took.

## The table and the SQL

Next to the answer, choose how to read it:

- **Chart**, the figure
- **Table**, all its numbers
- **SQL**, the query that ran on your warehouse

In the SQL, point at a word of the question: the part of the query that it wrote lights up. **Open in SQL** takes the query to the [SQL page](/analytics/sql/), where you can change it and run it again. **From a program** writes the same question in curl, Python or JavaScript, for the [API](/analytics/api/).

![The query behind an answer](/screenshots/sql-view.webp)

## Where the numbers come from

Each question is a query on your warehouse, over every row that matches it. There is no sample, no copy of your data, and nothing to keep up to date: your conditions are the `WHERE` of the query.

An answer is kept in memory for a few minutes, so that asking the same thing twice costs your warehouse only one query.

---
title: Funnel analysis on your data warehouse
description: See where people stop on the way from one event to another. Funnels of 2 to 10 steps, computed on your DuckDB, Snowflake, ClickHouse, Databricks or PostgreSQL warehouse.
---

A funnel shows how many people go from one step to the next, and where they stop.

> How many people did **ProductViewed**, then **AddToCart**, then **CheckoutStarted**, then **PurchaseCompleted** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![A funnel of the sample store: the place where most people stop is in red](/screenshots/funnel.webp)

The answer names the step that loses the most people. This is usually the first one to look at.

## Choose the steps

Click a step to replace it, and **+** to add one, up to ten. With three steps or more, the menu of a step can also remove it.

The first time, stratif.io suggests a few steps found in your events. After that, it starts from the last funnel you looked at on this connection.

## How people are counted

- Each person counts once, however many times they did a step.
- The steps are in order. What people do in between does not matter.
- The same event can be two steps: the second one counts those who came back to it later.
- All the steps are inside the period. There is no other time limit: two steps can be a minute or a month apart.
- A condition applies to every step. With "on mobile", a step done on a computer does not count.

The time starts at the first time somebody did the first step in the period.

## Read the table

**Table** has the same funnel in numbers: how many people reached each step, their share of the step before and of the first step, how many stopped before it, and how many times the event was done in all.

## Compare two groups

Change a condition and look at what moves: the same funnel in France, then in Germany. The address keeps each question, so you can open them in two tabs.

## Who stopped, and who did not

Click the number of a step, or the people who stopped before it. Their [thread](/analytics/thread/) says who they are, what they did next, and what makes them different from those who went on.

## What they did instead

The button under the answer opens the [paths](/analytics/paths/) between the first step and the last: every way that people took to get there.

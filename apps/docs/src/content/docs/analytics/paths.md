---
title: Path analysis on your data warehouse
description: See which ways people take through your product, after any event or before it. Path analysis computed on your DuckDB, Snowflake, BigQuery, ClickHouse, Databricks, PostgreSQL or MySQL warehouse.
---

Paths shows what people do before and after an event, in the order they did it.

> Which way do people go from **ProductViewed** to **anywhere**, in up to **5 steps**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Paths: what people do after an event, step by step](/screenshots/paths.webp)

A [funnel](/analytics/funnel/) checks a way that you have in mind. Paths finds the ones that people take.

## After an event, or before it

Choose the event where the ways start and leave the other end at **anywhere**. Each column is one step later, and the height of a box is how many times people got there. The three most common events have a colour, the same on every page.

To look backwards, choose where the ways end. From **anywhere** to **PurchaseCompleted** shows what comes just before a purchase.

## From one event to another

Choose both ends to get a list: the ways between them, starting with the one that most people take. When most of the ways go through the same step, the answer names it.

Click a way to see it as a [funnel](/analytics/funnel/).

## How ways are counted

- The steps of a way come right after each other, and every event is a step. In a funnel, what people do in between does not matter: here it does.
- Somebody who takes the same way twice is one person and two times.
- Conditions apply to every step. With "on mobile", what people do on a computer is left out, as if it had not happened.

**Table** has the 100 most common ways, with the people, the times, and the average time from the first step to the last.

## Set limits

The menu next to the dates opens with **+** and adds a limit to the question:

- a smallest number of steps, when both ends are chosen
- a longest time between two steps
- everything in one visit

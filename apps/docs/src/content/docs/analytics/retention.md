---
title: Cohort retention on your data warehouse
description: Of the people who arrived in the same week, how many came back in the next ones? Daily, weekly, monthly, quarterly and yearly cohorts, computed on your own events.
---

**Cohorts** is the first page of the section **Retention**. It answers "Do they come back?".

> How many people came back each **week**, of those who arrived between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Retention: one row for each week of arrival, and the curve of everybody](/screenshots/retention.webp)

## Read the table

- A row is the people who arrived in the same week, with how many they are.
- A column is a week after that: 1 is the next one.
- A cell is the share of them who came back that week, and did anything. The darker it is, the more of them there were.
- A week that is not over yet stays empty.

Under **How to read it**, one of the rows is written out in full.

Click a cell to follow these people with the [thread](/analytics/thread/): what they did that week, where they are, who did not come back. The number of a row has everybody who arrived that week.

People arrive with their first event of all time, even when the period starts later. With a condition, it is their first event that meets it.

## What changed

stratif.io looks for a date after which people come back more, or less, than those who arrived before. When there is one, the answer says so, the table marks its row, and the chart next to it draws both groups: **before**, and **since**.

**See what else changed then** opens a [thread](/analytics/thread/) on everybody who came from that date on. It starts with what sets them apart from the rest of the time: a new source, a country, something that they do. It is also a good time to remember what you shipped.

Sometimes only a few weeks are apart, and those who arrived next are like before: a campaign brought many people who did not stay. The answer then names these weeks, and the chart draws them next to **the others**. When there is a single one, **See who they are** opens the [thread](/analytics/thread/) of its people.

When nothing stands out, the answer is the share of people who come back the week after they arrive, and the chart follows everybody.

When nobody is ever seen from one month to the next, the reason can be the tool: Umami gives everybody a new identity each month. The answer then leads to each week.

## How far it goes

People can be followed by day (30 days), week (12), month (6), quarter (4) or year (3). The menu only has the units that suit the period: it takes several weeks to compare weeks.

---
title: Event trends over time
description: Follow events, active users or any number over time, and split them by event, country, plan or any other property of the events in your warehouse.
---

Trends answers "Is this going up or down?".

> How many **events** per **week**, **by event**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Trends: events per week, one layer for each event](/screenshots/trends.webp)

The answer gives the total and how it changed since the period before. Then it names what comes first and, by week or longer, the biggest jump, which is marked on the chart.

## What you can count

The first word of the question is the measure:

- **events**: every row of your table
- **people**: each person once
- the **average**, **total**, **smallest** or **largest** value of a number, such as a price
- how many **different values** a property has, such as cities

Only the properties that you [mapped as numbers](/analytics/connecting-a-warehouse/#event-properties) can be added up or averaged.

## Split it

**by event** separates the total into layers, one for each event. Choose any other property, the hour of the day or the day of the week, or **all together** for a single line.

The most common values have their own layer, and the rest are put together at the top.

Layers add up to the total, so they are only used when that is true. A person can use two devices in the same week, and an average is never a sum: stratif.io then draws a small chart for each value, with its own scale.

## Take it further

**Table** has every number of the chart, the latest first. From there, **Open as a pivot** asks the same question in a [pivot table](/analytics/pivot/), with as many rows, columns and measures as you want.

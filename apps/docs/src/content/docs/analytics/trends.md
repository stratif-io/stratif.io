---
title: Event trends over time
description: Follow events, active users or any number over time, and split them by event, country, plan or any other property of the events in your warehouse.
---

Trends answers "Is this going up or down?".

> How many **events** per **week**, **by event**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Trends: events per week, a curve for all of them, then a row of rings for each event](/screenshots/trends.webp)

The answer says what comes first, then the total and how it changed since the period before. When something is unusual, it says that too, and the chart marks it in red: a value that goes far over its usual share for a while or, by week or longer, a jump. A few events more, that chance can bring, are not news. Neither is a week that only comes back to what it was before a low one, nor a change that an average has all the time.

## What you can count

The first word of the question is the measure:

- **events**: every row of your table
- **people**: each person once
- the **average**, **total**, **smallest** or **largest** value of a number, such as a price
- how many **different values** a property has, such as cities

Only the properties that you [mapped as numbers](/analytics/connecting-a-warehouse/#event-properties) can be added up or averaged.

## Split it

**by event** draws everything together as a curve, then a row for each event, on the same dates. The bigger the ring, the higher the number. Point at a week, or press the arrow keys, to read its numbers.

Choose any other property, the hour of the day or the day of the week, or **all together** for the curve alone.

What has a logo, such as a browser, a system or a site, has the colour of its logo. Among the other values, the three most common have a colour of their own, and the rest is grey. A value has the same colour on every page. The last row puts the rarest together.

![Trends by browser: each row has the logo of a browser, and its colour](/screenshots/trends-split.webp)

When rings would be too close to each other, as with the days of three months, each row becomes a ribbon: the thicker it is, the higher the number.

A person can use two devices in the same week. They are then in both rows, and only once in the curve. Such rows cannot be added up, so the rarest values are left out, and the chart says how many.

An average has no size, and neither has a number under zero. stratif.io then draws a small chart for each value, with its own scale. A week with nothing to average has no number: it is not zero, and the line goes straight over it.

## Look closer

Drag across some weeks, on the curve or on the rings: they become the [period](/analytics/asking-a-question/#the-period) of the question, and you see them day by day.

## Follow the people behind a number

Click a ring to follow its people in a [thread](/analytics/thread/): "in France, the week of Nov 23". A click on the curve takes everybody of that week, and a click on the name of a value takes its people over the whole period. With the keyboard, Enter takes the week that you are reading.

## Take it further

**Table** has every number of the chart, the latest first, for the 20 biggest values. From there, **Open as a pivot** asks the same question in a [pivot table](/analytics/pivot/), with as many rows, columns and measures as you want.

---
title: Funnel analysis on your data warehouse
description: See where people stop on the way from one event to another, and compare the groups that go there. Funnels of 2 to 10 steps, computed on your DuckDB, Snowflake, BigQuery, ClickHouse, Databricks, PostgreSQL or MySQL warehouse.
---

A funnel shows how many people go from one step to the next, and where they stop.

> How many people did **PageView**, then **AddToCart**, then **CheckoutStarted**, then **PurchaseCompleted** **all together**, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![A funnel of the sample store: the place where most people stop is in red](/screenshots/funnel.webp)

The answer names the step that loses the most people. This is usually the first one to look at.

## Choose the steps

Click a step to replace it, and **+** to add one, up to ten. With three steps or more, the menu of a step can also remove it.

The first time, stratif.io suggests a few steps found in your events. After that, it starts from the last funnel you looked at on this connection, without the steps that people can skip.

## Compare groups

Change **all together** into **by country**, **by OS** or any other property. The funnel is then made of rings, one for each step. Every ring has the same groups, and a group that stops has a smaller part of the next ring:

![A funnel by OS in rings: iOS is 29% of the carts, 24% of the checkouts, and 13% of the orders](/screenshots/funnel-groups.webp)

The answer compares each group with all the others, at each step and all the way, and names the one whose difference is the surest. The group needs at least 10 people, and a gap that chance makes less than once in a hundred, however many groups there are. 2% against 4% is worth telling, 52% against 54% is not. When no group is different enough, the answer is that the property makes no clear difference. When no group has these 10 people, as with an amount that is never twice the same, it says so and compares nothing. A group that you pick yourself keeps its numbers, and the answer tells you when the difference is not clear.

Click a group, in a ring or above them, and the numbers are its own. Under each share, **vs 91%** is the share of all the others. Click a number to open the [thread](/analytics/thread/) of these people.

The rings go from left to right when there is room, else from top to bottom. The two arrows on the right choose the other way, and your browser remembers it.

The biggest groups have a part of their own, and all the others share one. **Table** has the numbers of up to 50 groups.

## A step that people can skip

Some steps are not for everybody: a coupon, a question to the support, a payment that is refused. In the menu of a step that is between two others, **People can skip it** puts it beside the way. Two steps in a row cannot both be skipped.

> How many people did **cart_added**, then **checkout_started**, with or without **payment_failed**, then **order_placed** by **OS** between **Nov 16 and Dec 27**?

![The same funnel with a fourth ring under the others: most of the refused payments are on iOS, and one person in five pays after one](/screenshots/funnel-skip.webp)

Here, 75% of the people who start the checkout order without a refused payment. 18% have one, most of them on iOS, and 20% of these order after it. **All together**, this is what the answer says: "After “payment_failed”, 20% go on to “order_placed”".

## How people are counted

- Each person counts once, however many times they did a step.
- The steps are in order. What people do in between does not matter.
- The same event can be two steps: the second one counts those who came back to it later.
- All the steps are inside the period. There is no other time limit: two steps can be a minute or a month apart.
- When the period is over, the answer says so: "418 people did not go on to “subscribed” by Nov 30". Some of them can have done it since.
- A condition applies to every step. With "on mobile", a step done on a computer does not count.
- The first step says in which group people are. Somebody who adds to the cart on a phone and pays on a computer is with the phones.
- A step that people can skip counts when it comes after the step before it, and before the first time they did the next one. The other steps have the same numbers with it and without it.

The time starts at the first time somebody did the first step in the period.

## Read the table

**Table** has the same funnel in numbers: how many people reached each step, their share of the step before and of the first step, how many stopped before it, and how many times the event was done in all. With groups, it has a line for each one: its people at each step, with their share of the step before.

## Who stopped, and who did not

Click the number of a step. When the funnel is not made of rings, those who stopped before a step have a number to click too. Their [thread](/analytics/thread/) says who they are, what they did next, and what makes them different from those who went on.

## What they did instead

The button under the answer opens the [paths](/analytics/paths/) between the first step and the last: every way that people took to get there.

---
title: Following people with the thread
description: Start from everybody and keep a part of them with each click, by event, country, device or date. The thread says who they are, what they did next, and what makes them different.
---

The thread answers "Who are these people, and what did they do?". You start from everybody, and each click keeps a part of them.

> Who came, and what did they do between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![A thread on the sample store: people who added something to their cart, then those who did not buy](/screenshots/thread.webp)

Here, 8,273 people added something to their cart, and 2,139 of them did not buy afterwards. Of these, 729 started a checkout.

## One click after the other

Each line is some people. On its right are the ways to look at them:

- **Events**: what they did. After an event, it becomes **Afterwards**: all that they did from there, or that they stopped
- **Country**, **Device** and the other properties of your events. **+** has the ones that are not shown
- **Time**: when they came
- **Return**: whether they came back on another day

Click a row to keep its people. They go to the next line, with the same number. **without**, at the end of a row, keeps the others.

**reopen** shows all the rows of a line again, and the lines under it go away. Under the last number, **The 6,134 others** changes sides: from those who did not buy to those who did.

## What stands out

Above the rows, a sentence says what is worth knowing. A row is in red when these people are clearly different from the others:

> 96% came back on another day, against 73% of the 4,773 others

This one is about the people who started a checkout. The others are the people that your last click left out or, after a month, the other months. A difference that can be chance is not in red. When nothing stands out, the sentence says what comes first, and what it is for the others.

## Start from any number

A number of another page opens the thread of the people behind it. The pointer becomes a needle where you can click:

- **Overview**: a number of the story, a point of the curve, a pack of beads, an event, or **Follow these people**
- **Trends**: a ring, a point of the curve, or the name of a value
- **Funnel**: the number of a step, for everybody or for one group. When it is not made of rings, the people who stopped before a step too
- **Loyalty**: how many people came on so many days, or how many of them are gone
- **Cohorts**: the people who arrived in a week, or those of them who came back in another one
- **Engagement**, **Sources**, **Hours**, **Delays**, **Signals**, **Habits** and **Lifecycle**: every number, in the chart and in the table

The thread then says what the page has counted: "1,285 of the 11,636 people did not come in the week of Nov 30 but did the week before".

With the keyboard, the arrows read a chart and Enter follows what you read.

## Take them to the other pages

**See them in…** opens another page with only these people: one by one in [People](/analytics/people/), over time in [Trends](/analytics/trends/), step by step in [Paths](/analytics/paths/), where they stop in a [funnel](/analytics/funnel/).

The sentence of that page then says so: "among those who did “AddToCart” and did not do “PurchaseCompleted” afterwards". Click these words to go back to the thread, or to have everybody again.

## How people are counted

- Each person counts once in a row, and can be in several of them: somebody can come from two countries.
- Events are in order, as in a [funnel](/analytics/funnel/#how-people-are-counted). The next one is after the ones you already have, with anything in between.
- What they did next is looked for until the last day of the period. When this day is past, the sentence says it: "did not do “PurchaseCompleted” by Nov 30".
- After a choice in **Time**, only these days count in the lines that follow.
- A property is true when at least one event has it. **No country** means that none of their events has one.
- From a page about a single event, only this event counts: "did it from newsletter" is about the purchase, and not about another visit.
- From a funnel by OS, "did it on iOS the first time" is about its first step: what people do later on a computer changes nothing.

**Table** has every line with its share of the one above, and **SQL** has the query of the last one. The address of the page has the whole thread: send it, and others see the same people.

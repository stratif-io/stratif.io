---
title: Product analytics overview
description: How many people came, what they did, and whether it is more than before. Users, events, visits, retention and stickiness, computed on your own warehouse.
---

The first page answers "What happened?". It is the one to open in the morning.

> What happened each **week** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![The overview: the answer, five measures, a curve against the period before, and an answer for each section of the menu](/screenshots/overview.webp)

## Compared with the period before

Each number is compared with the same number of days just before: the last seven days with the seven days before them. On the chart, the line is the period you asked about, and the dashes are the one before.

The comparison is only there when your events go back far enough to cover it.

## The measures

Click a number to see how it moved. The page starts with five of them. **Measures** adds the others, and your choice is kept in your browser, for each connection.

| Measure                | What it counts                                                        |
| ---------------------- | --------------------------------------------------------------------- |
| **People**             | Everybody who did something, counted once                             |
| **Events**             | Everything they did                                                   |
| **WAU**                | Weekly active users: people here in the last seven days of the period |
| **Visits**             | Events that follow each other. A visit ends after 30 quiet minutes    |
| **Time per visit**     | From the first event of a visit to its last one, on average           |
| **Events per visit**   | How much people do in one visit, on average                           |
| **New people**         | Their very first event is in the period                               |
| **Returning people**   | Already here in the 30 days before the period                         |
| **Back after a break** | Here again after more than 30 days away                               |
| **People who left**    | Here in the period before, and not in this one                        |
| **Days per person**    | On how many different days each person came, on average               |
| **Power users**        | People who came on at least 4 different days                          |
| **Retention rate**     | Of the people here in the period before, the share that came again    |
| **DAU / MAU**          | People here on an average day, out of those here in the last 30 days  |

The 30 minutes, the 30 days and the 4 days are [settings of the connection](/analytics/connecting-a-warehouse/#advanced-options).

For the numbers that are about everybody, a click on a point follows the people of that day, week or month in a [thread](/analytics/thread/). **Follow these people**, under the answer, starts from all of them.

On the chart, each point is the number of its own day, week or month. For **People who left** by week, a point counts the people who were here the week before, and not in that week. The same person can be in several points, so they do not add up to the number above.

## One answer for each section

Under the chart, the sections of the menu each have an answer already. Click one to open its page:

- **Audience**: where new people come from, with the [sources](/analytics/more-questions/#sources)
- **Behavior**: the events that most people did, which lead to the [trends](/analytics/trends/). Click one of them to follow its people
- **Conversion**: where people stop in a [funnel](/analytics/funnel/): the last one you looked at, or one made from your own events
- **Retention**: how many people come back, with the [cohorts](/analytics/retention/) of those who arrived in the period

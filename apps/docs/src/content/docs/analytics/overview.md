---
title: Product analytics overview
description: What goes wrong and what goes better, how many people came, what happened since the first event, and whether it is more than before. Users, events, visits, retention and stickiness, computed on your own warehouse.
---

The first page answers "What happened?". The first time, it tells the history of your application since its first event. Then it is the one to open in the morning.

> What happened each **week** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![The overview: the answer, five measures, a curve, the moments of the period, and a hundred beads for how much people do](/screenshots/overview.webp)

## What goes wrong, first

You do not have to know where to look. The page watches by itself whether people finish what they start, whether new ones come back, where they come from, and who leaves. When something breaks, it starts with that:

![What goes wrong: in German, a recipe leads to a planned menu much less often than elsewhere. Under it, fewer new people come back since an ad brings many of them, and people cook more recipes since October](/screenshots/what-goes-wrong.webp)

Each chart shows the last weeks, in red since the day it started. The page looks for four things:

| What goes wrong                     | What it is                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A step that breaks**              | An event that usually follows another one within a day, and that now follows it much less often, for everybody or only for some people                            |
| **A source that stops**             | A campaign, a site or a channel that brought people every week, and that has brought a quarter of them at most for three weeks                                    |
| **New people who do not come back** | Of those who come for the first time, fewer come again within a week                                                                                              |
| **People who leave**                | People of the same customer, country or platform. Many of those who came in one month have not come once in the last three weeks, much more often than the others |

It compares your platforms, versions, countries, plans or customers to say for whom. It reads the 26 weeks that end with the period, and a whole year for the new people. It tells three things at most: one of each kind, in the order of this table, then the others. What is over is not told, nor what chance can explain. The last day of your events does not count: it may not be over.

### When other people come

A number can fall while nobody does anything differently. An ad brings people who do not stay, more carts have to pay their delivery, robots open your pages. The page then says who they are:

> **36% of new people came back within a week, against 55% before.** Between Jun 15 and Dec 20, more of them came from Meta Ads. 13% of these 3,702 people came back, against 54% of the others.

On the chart, the grey line is their part of the new people. The date is the one when they start to be more: it can take weeks before the number of everybody falls. The page only says so when more of these people come, while they and the others do as they did before.

### When a source stops

Two things can happen: people no longer come from there, or they still do and nothing says it any more, because a link lost its label. The page looks for another place that has gained about as many people in the four weeks that follow, and names it. It cannot tell whether they are the same people.

It reads the properties that are in the category **Marketing**, such as a source, a campaign or a referrer. The setup of the connection chooses them by their name, and [you can change it](/analytics/connecting-a-warehouse/#event-properties).

### One thing that goes better

When there is room left, the page ends with good news, in teal: something that people finish more often than before, with a new version for example. It has to last for four weeks, and after twelve it is no longer news.

### Where it leads

An underlined number opens the [thread](/analytics/thread/) of these people. **See how many people stop, by app version** opens the [funnel](/analytics/funnel/) of the step that breaks, with these people next to the others. The chart counts times, and the funnel counts people: somebody who pays at the second try has not stopped there. Each person is there once, with the version of their first try, so a group can have fewer people than in the sentence.

### What it does not see

No news is not good news. The page says nothing of a few people, nor of a small decline. It compares people, so it does not look for the page or the product that has a problem. New people are only known after eight weeks of events: before that, most of them are only new for your warehouse. With [Umami](/analytics/connecting-a-warehouse/#the-tools-that-it-knows), nobody can tell who is new, unless your site calls `umami.identify()`: everybody has another identity each month.

An event that your servers send about somebody, such as a mail, counts as something that this person did.

With a condition, such as **on iPhone**, it only looks at the steps and at the sources: it does not see the rest of what people do, so it cannot say who is new, nor who left. It looks for nothing when you ask about a single event, or about people picked in a thread. And an event that you rename looks like a step that breaks.

On a large warehouse, this search can take half a minute the first time. The title waits for it, for five seconds at most, and the rest of the page does not. After one minute it stops, and tells what it has found so far. Its answer is kept for six hours at most.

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

Drag across the chart to look closer at some days: they become the [period](/analytics/asking-a-question/#the-period) of the page, which then answers for them only.

On the chart, each point is the number of its own day, week or month. For **People who left** by week, a point counts the people who were here the week before, and not in that week. The same person can be in several points, so they do not add up to the number above.

## What happened, in a few moments

Under the chart, a few sentences tell the story of the period, about the people who came:

| Moment                         | What it is                                                       |
| ------------------------------ | ---------------------------------------------------------------- |
| **The start**                  | When the first event was, and how many people came in that month |
| **The rise**, **the drop**     | A month that is far from the one before, and how long it lasted  |
| **The climb**, **the decline** | Five months or more that go the same way                         |
| **The calm**, or **steady**    | Months in a row that look like each other                        |
| **The record**                 | The month with the most people                                   |
| **So far**                     | The month that is not over. It is compared with nothing          |

These are months over more than 200 days, weeks from four weeks on, and days for a shorter period. There are never more than five moments, and none when nothing stands out: a number that moves as much as it always does is not a story.

> **August, the record.** 540 people, 35% more than in July. 80 of them were in Iceland: 15%, against 2% in the other months.

The last sentence is there when the people of a month are not like those of the others, or when a single day made that month. In a calm or a steady time, it names the day when almost nobody came: "Only 90 of them came on Dec 8, against 1,200 on a usual Tuesday". This is often a day when the events were not sent.

Below, a habit is told when there is something to say: what people do more than before, or less. When a share only falls because many more people came, the sentence says that instead.

Put the pointer on a moment to light its part of the curve, or on the curve to find its moment. Every underlined number leads to its people, in a [thread](/analytics/thread/).

## As if they were a hundred

Under the story, your people are a hundred beads:

![A hundred beads for a hundred people: 2 did a single thing, 51 did more on one day, 47 came back on another day](/screenshots/a-hundred-people.webp)

| Colour   | Who they are                          |
| -------- | ------------------------------------- |
| **Grey** | They did a single thing in the period |
| **Teal** | They did more, all on one day         |
| **Gold** | They came back on another day         |

**Everybody** can also be by source, by country or by device: the same hundred beads gather in packs, and the title names those who do much more than the others, or much less. A click on a pack follows its people in a [thread](/analytics/thread/), and a click on the title opens the page of this question, [Engagement](/analytics/more-questions/#engagement).

## One answer for each section

The sections of the menu each have an answer already, under the beads. Click one to open its page:

- **Audience**: where new people come from, with the [sources](/analytics/more-questions/#sources)
- **Behavior**: the events that most people did, which lead to the [trends](/analytics/trends/). Click one of them to follow its people
- **Conversion**: where people stop in a [funnel](/analytics/funnel/): the last one you looked at, or one made from your own events
- **Retention**: how many people come back, with the [cohorts](/analytics/retention/) of those who arrived in the period. When nobody is ever seen a month later, as with [Umami](/analytics/connecting-a-warehouse/#the-tools-that-it-knows), it counts by week

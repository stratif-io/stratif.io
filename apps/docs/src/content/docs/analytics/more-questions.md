---
title: Sources, engagement, hours, delays, habits, lifecycle and signals
description: Where new people come from, how much they do, at what time they come, how long they take, how often they come, who leaves, and what goes with a purchase. Seven analyses computed on your own data warehouse.
---

Seven more questions, each with its page in the menu: Engagement and Sources in the section **Audience**, Hours in **Behavior**, Delays and Signals in **Conversion**, Habits and Lifecycle in **Retention**. They work as the others do: click a word to change it, then read the answer, its table or its SQL.

Every number opens the [thread](/analytics/thread/) of its people: those who came from one place and then bought, those who came last week and not this one. There, you see what makes them different, and what they did next.

## Sources

> Where do new people come from, by **referrer**, and how many then do **PurchaseCompleted** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Sources: one line for each referrer, with its new people and those who then bought](/screenshots/sources.webp)

- People are new with their first event of all time, and come from what this event says. **referrer** can be any property of your events: a campaign, a country, a device. With **event**, it is the first thing that they did: the page starts with it when your events do not say where people come from.
- **direct or unknown** is everybody whose browser did not say where they came from. They typed the address, or used a bookmark, or a link in an app or an email. Robots are there too.
- The light bar is how many they are. The dark one is how many of them then did the event, before the end of the period.
- When the people of one place do it more than the others, and chance does not explain it, the answer names this place.

## Engagement

> Do people do more than one thing, and come back, by **source** between **Sep 1 and Nov 30**, on **all platforms**, with **any app version**?

![Engagement: a hundred beads for a hundred people, in packs by where they come from. 8% of people from TikTok came back on another day, against 67% of the others](/screenshots/engagement.webp)

- It draws your people as if they were a hundred. The number under each pack is how many of them it has: here, 34 come from TikTok.
- **Grey** did a single thing in the period, **teal** did more, all on one day, and **gold** came back on another day.
- The answer names those who do much more than the others, or much less, when chance cannot explain it. They are at least 5% of the people.
- As for the sources, **source** can be any property of your events, and people are in the pack of their first event of the period.
- A condition, such as **in Germany**, chooses the people. Then all that they did in the period counts, and not only the events that have this country: many tools only write where somebody comes from on the first event of a visit.

## Hours

> At what time do people do **anything** on **any day**, between **Sep 28 and Dec 27**, in **Germany**, on **all devices**?

![Hours: a clock of 24 hours, with a petal for each one, and a small clock for each day of the week](/screenshots/hours.webp)

- It is a clock of 24 hours: noon is at the top, midnight at the bottom, and the night is grey. The bigger the petal, the more people come at this hour, on an average day.
- Somebody counts once for an hour, on each day that they come.
- The small clocks are the days of the week, all on the same scale. Click one to look closer: the answer is then about this day, and so is the address of the page. The line on its petals is an average day of the week.
- The answer names what stands out, when chance cannot explain it: the busiest hour, the hours when nobody comes, a quiet weekend.
- The hours are those of the dates in your warehouse, most often in UTC. They are not the hours of each person: in UTC, eight in the evening in New York is one in the morning.
- A date that says midnight, to the second, is a day without a time. It does not count, and the line under the answer says how many there are.

## Delays

> How long after **ProductViewed** do people do **PurchaseCompleted** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Delays: one column for each length of time, from under a minute to over 30 days](/screenshots/delays.webp)

- The time goes from the first time somebody does one event in the period, to the first time they then do the other.
- "Half of them take 4 days or less" is about the people who did both. The line under it says how many they are.

## Habits

> During how many **weeks** did people do **anything** between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Habits: one column for each number of weeks](/screenshots/habits.webp)

- Column 1 has the people who came in one week only, column 2 those who came in two of them, and so on. Those who came more than 30 times are in the last one.
- **anything** can be one event: how many weeks people bought in, for example.
- The line under the answer counts the regular ones, from 4 on. This number is the **Power user threshold** of [the connection](/analytics/connecting-a-warehouse/#advanced-options).

## Lifecycle

> Each **week**, how many people are new, stay, come back or leave between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Lifecycle: who is there each week, and under the line, who is gone](/screenshots/lifecycle.webp)

| Layer          | Who they are                                                |
| -------------- | ----------------------------------------------------------- |
| **New**        | It is the week of their first event of all time             |
| **Here again** | They came the week before too                               |
| **Back**       | They had come before, but not the week before               |
| **Gone**       | They came the week before, and not this one. Under the line |

A week that is not over has nobody gone: those who are missing can still come.

When everybody is new and then gone, month after month, the reason can be the tool: Umami gives everybody a new identity each month. Ask about weeks instead.

Drag across some weeks to look closer: they become the [period](/analytics/asking-a-question/#the-period) of the question.

## Signals

> What do people do before **PurchaseCompleted**, more than the others, between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![Signals: the events that go with a purchase, with the share of people who buy with and without each one](/screenshots/signals.webp)

- Each line is another event. **With it** is the share of the people who did this event, and then what you ask about. **Without it** is the same share among the others.
- What people do after the event you ask about is left out: it cannot have led to it.
- An event is there when enough people did it, and when the difference is more than chance.

One goes with the other, and it may not be the reason. Those who start a checkout buy more often: this does not say that a bigger button would sell more.

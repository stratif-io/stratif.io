---
title: Individual people and their event history
description: Find a person in your data warehouse and read everything they did, visit by visit, down to the properties of each event.
---

People shows who is behind the numbers, one person at a time.

> Who was here between **Sep 25 and Dec 23**, in **all countries**, on **all devices**?

![People: everything that somebody did, visit by visit](/screenshots/people.webp)

It helps when a number is hard to explain: look at what a few of these people did.

## Find somebody

The list has everybody who matches the question, the last ones first, with how many events each of them did in the period. The names are the user IDs of your table. When you change the question and it leaves out the person you were reading, the first one of the new list takes their place.

Type a part of an ID to search. An e-mail or a name is found only when it is the ID. In [Events](/analytics/events/), a click on a user ID opens the same page.

## Read what they did

Here the period no longer matters: you see everything this person did, from their first event to the last.

- **The line** has all their events. The first time they did each step of your [funnel](/analytics/funnel/) is in red, with its date.
- **The visits** are below, the last one first. Click one to see its events, and click an event to see all its properties.
- **The properties** of their last event are on the side: country, device, and the others that you [mapped](/analytics/connecting-a-warehouse/#event-properties).

A visit ends after 30 minutes without an event. You can change this in the [settings of the connection](/analytics/connecting-a-warehouse/#advanced-options).

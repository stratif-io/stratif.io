---
title: The sample store
description: stratif.io comes with an online store to explore, about 12,000 people and 250,000 events over 90 days, always up to date. Try funnels, retention and paths before connecting your own warehouse.
---

The first time it starts, stratif.io creates a small online store to explore: about 12,000 people and 250,000 events over the last 90 days. It is a DuckDB file on your computer, connected under the name **Sample DuckDB**.

The data never gets old. Events move forward with the calendar, so the last seven days always have something to show.

## What is in it

| Event               | The person                                |
| ------------------- | ----------------------------------------- |
| `PageView`          | visits a page. Every visit starts with it |
| `ProductViewed`     | looks at a product                        |
| `AddToCart`         | adds it to the cart                       |
| `CheckoutStarted`   | starts to pay                             |
| `PurchaseCompleted` | has paid                                  |

Each event also has a country, a city, a device, a browser, an operating system and a referrer. People have a name, an email, a phone number and a date of birth, all invented.

## Where to start

1. In [Trends](/analytics/trends/), click the dates and take the last 90 days: is the store growing, and which events come first?
2. In [Funnel](/analytics/funnel/), see where people stop between looking at a product and paying. Then change the country or the device.
3. In [Retention](/analytics/retention/), choose **week** to see how many people come back week after week.
4. In [Paths](/analytics/paths/), start from `AddToCart` to see what people do with a full cart.
5. In [People](/analytics/people/), read what somebody did, visit by visit.

## Connecting your own data

[Connect your warehouse](/analytics/connecting-a-warehouse/), then choose it at the bottom of the menu: click the name of the connection to switch from one to the other. Both can stay side by side.

To remove the sample, delete the **Sample DuckDB** connection, then the file `sample.duckdb` in the [data directory](/analytics/configuration/#data). It does not come back as long as you have another connection. To never create it, set `STRATIFIO_SAMPLE_DATA=false` before the first start.

If you installed stratif.io before v0.42, your sample stops at the day you installed it. Delete the connection and the file, then restart to get the new one.

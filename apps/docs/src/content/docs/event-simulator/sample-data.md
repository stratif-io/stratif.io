---
title: Sample Data — Learn Product Analytics on a Realistic Store
description: stratif.io ships with a synthetic e-commerce dataset — about 37,000 users and 190,000 events over 90 days, always up to date. Explore funnels, retention, and user journeys without connecting your own warehouse.
---

The first time it starts, stratif.io creates a small online store to explore: about 37,000 users and 190,000 events over the last 90 days. It is a DuckDB file on your computer, connected under the name **Sample DuckDB**.

The data never gets old. Events move forward with the calendar, so "the last 7 days" always has something to show. Two weeks before today, a campaign brought three times more new users for five days: look for it in the trends.

## What's in it

| Event               | The user                                    |
| ------------------- | ------------------------------------------- |
| `PageView`          | visits a page. Every session starts with it |
| `ProductViewed`     | looks at a product                          |
| `AddToCart`         | adds it to the cart                         |
| `CheckoutStarted`   | starts to pay                               |
| `PurchaseCompleted` | has paid                                    |

Each event also has a country, a city, a device, a browser, an operating system and a referrer. Users have a name, an email, a phone number and a date of birth, all invented.

## Suggested exploration

1. **Trends** — plot `PurchaseCompleted` over time to see daily conversion volume
2. **Funnel** — build `PageView → ProductViewed → AddToCart → CheckoutStarted → PurchaseCompleted` to see where shoppers leave
3. **Retention** — set `PageView` as the first action; see how many users come back week after week
4. **Paths** — start from `AddToCart` to explore what users do before and after
5. **People** — browse individual user profiles and their full event history

## Connecting your own data

[Connect your warehouse](/analytics/connecting-a-warehouse/) from **Connections → New Connection**, then choose it at the top of the page. Both connections can stay side by side.

To remove the sample, delete the **Sample DuckDB** connection, then the file `sample.duckdb` in the [data directory](/analytics/configuration/#data). It does not come back as long as you have another connection. To never create it, set `STRATIFIO_SAMPLE_DATA=false` before the first start.

If you installed stratif.io before v0.42, your sample stops at the day you installed it. Delete the connection and the file, then restart to get the new one.

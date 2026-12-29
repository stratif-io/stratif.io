---
title: The API of stratif.io
description: Ask from a program what you ask in the interface, and get the same numbers in JSON from your own server. In curl, Python or JavaScript, with or without the interface.
---

Every question has an address on your own server. A program that asks it gets the numbers of the page, in JSON, and the SQL behind them.

![API: how a program asks for sources, in curl, and what the server answers, with what each field is](/screenshots/api.webp)

## Take a question from a page

On the page of a question, such as **Trends** or **Funnel**, choose **SQL** next to the answer, then **From a program**. The question is there in curl, Python or JavaScript, with its period and its conditions. Under it is what your server answers, and what each field is.

**API** has every address. It is in the menu, in the section **Data**. Click a word to change the question: the code and the answer follow.

An agent, or a tool that makes a client, reads the same thing at `/openapi.json` on your server, in the [OpenAPI](https://www.openapis.org/) format.

## Without the interface

A program can do everything, from the connection to the answer. This one connects a database, looks for its events, keeps what it finds, then asks a question:

```python
import requests

SERVER = "http://localhost:6870/api"

shop = requests.post(
    f"{SERVER}/connections/",
    json={
        "name": "Shop",
        "db_type": "postgresql",
        "credentials": {
            "host": "db.example.com",
            "database": "shop",
            "user": "reader",
            "password": "…",
        },
    },
).json()

# What the interface does when you connect a database: it looks for the events.
setup = f"{SERVER}/connections/{shop['id']}"
found = requests.post(f"{setup}/discover", json={}).json()
requests.put(f"{setup}/schema", json=found["settings"])
requests.put(f"{setup}/filters", json={"filter_fields": found["filters"]})

answer = requests.get(
    f"{SERVER}/analyses/habits",
    params={"connection_id": shop["id"], "unit": "week"},
).json()
print(answer["title"])
```

You do this once. Then `connection_id` is enough to ask: `/api/connections/` lists them.

What the search cannot know is in `found["questions"]`, each with a first answer. To change one, send `{"answers": {"<its id>": ["<your answer>"]}}` to `/discover` before you keep the settings.

## What most questions take

| Name                     | What it says                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `connection_id`          | Which connection answers. With a single one, leave it out                                                                          |
| `start_date`, `end_date` | Days, `2026-12-01`, or moments, `2026-12-01T10:00:00`. Both are in the period. Without them, the answer is about the whole history |
| `filters`                | A part of the events: `{"country": "US"}`, or `{"country": "US\|FR"}` for several values                                           |
| `people`                 | The people of a [thread](/analytics/thread/), whatever the question is about. The `sql` of the answer is without them              |

Your database computes each answer. stratif.io then keeps most of them for five minutes, as it does for the pages.

A question that is not right gets no answer: a wrong number that looks right is worse than an error. With `start` instead of `start_date`, or a property that does not exist in `filters`, the server says so. Only the names of the events are not checked: one that nobody did counts for zero. `/api/events` has them all.

## When there is no answer

`detail` says why, in one sentence.

| Status | What happened                                                                                 |
| ------ | --------------------------------------------------------------------------------------------- |
| 400    | The question is not right: a word is missing or does not exist, a number is out of its limits |
| 401    | The server asks for a key, and this one is not the right one                                  |
| 404    | There is no such connection                                                                   |
| 409    | The connection has no setup yet: nobody said where its events are                             |
| 503    | The database is not there, or it refused the account                                          |

`/api/query-studio/execute` runs the SQL that you write. When the database refuses it, the status is 200 and `error` says why.

## Before you share it

Without a setting, whoever reaches the server can ask, as in the interface: see [Open it to others](/analytics/installation/#open-it-to-others). [Two settings](/analytics/configuration/#api) ask programs for a key.

Until version 1.0, an address can change from a version to the next. The [release notes](https://github.com/stratif-io/stratif.io/releases) say so.

---
title: Configure stratif.io — Environment Variables and Settings
description: Complete reference for every environment variable in stratif.io — address, port, data directory, encryption key, product database, logs, and more.
---

stratif.io works without any configuration. Settings are environment variables, which it also reads from a `.env` file. After the [install script](/analytics/installation/), this file is `~/.stratifio/.env`. Restart the server after changing it.

## Server

| Variable                 | Default                 | Description                                                                                                                        |
| ------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `STRATIFIO_HOST`         | `127.0.0.1`             | Address to listen on. `0.0.0.0` accepts other computers: see [Open it to others](/analytics/installation/#open-it-to-others) first |
| `STRATIFIO_PORT`         | `8000`                  | Port to listen on. The install script sets it to `6870`                                                                            |
| `STRATIFIO_CORS_ORIGINS` | `http://localhost:5173` | Other websites allowed to call the API, separated by commas. The interface itself does not need it                                 |

## Data

| Variable                   | Default                              | Description                                                                                             |
| -------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `STRATIFIO_DATA_DIR`       | `data`                               | Where everything below is kept                                                                          |
| `STRATIFIO_PRODUCT_DB_URL` | an SQLite file in the data directory | Database of your connections and settings. For PostgreSQL: `postgresql+asyncpg://user:password@host/db` |
| `STRATIFIO_ENCRYPTION_KEY` | generated in the data directory      | Encrypts the credentials of your warehouses. At least 32 characters: `openssl rand -base64 32`          |
| `STRATIFIO_SAMPLE_DATA`    | `true`                               | Create the [sample data](/event-simulator/sample-data/) on the very first start                         |

If you change the encryption key, stratif.io cannot read the credentials it has already saved: enter them again.

## Logs

| Variable               | Default | Description                                |
| ---------------------- | ------- | ------------------------------------------ |
| `STRATIFIO_LOG_LEVEL`  | `INFO`  | `DEBUG`, `INFO`, `WARNING` or `ERROR`      |
| `STRATIFIO_LOG_FORMAT` | `json`  | `json`, or `console` to read them yourself |
| `STRATIFIO_LOG_SQL`    | `false` | Also log the queries sent to the warehouse |

## API

| Variable                 | Default | Description                                                            |
| ------------------------ | ------- | ---------------------------------------------------------------------- |
| `STRATIFIO_AUTH_ENABLED` | `false` | Ask for the key below, in the `X-API-Key` header, on analytics queries |
| `STRATIFIO_API_KEY`      | —       | The key                                                                |
| `STRATIFIO_DEBUG`        | `false` | Serve `/docs` and `/redoc`, and show errors in full                    |

The API key is for programs that call the API. It is not a login: the interface does not send it, so it stops showing data, and some routes do not ask for it. To protect stratif.io, put it [behind a proxy that authenticates](/analytics/installation/#open-it-to-others).

The reference of the API is at `/api/reference` on your own server.

---
title: Install stratif.io — Warehouse-Native Product Analytics Setup
description: Install self-hosted warehouse-native product analytics in one command. stratif.io runs next to your DuckDB, Snowflake, BigQuery, ClickHouse, Databricks, Postgres, or MySQL warehouse.
---

There are two ways to run stratif.io. Both start with [sample data](/event-simulator/sample-data/) and need no configuration.

## With the install script

You need `git` and `curl`, on Linux or macOS 14 and later.

```bash
curl -fsSL https://stratif.io/install.sh | sh
```

Open [http://localhost:6870](http://localhost:6870) when it says it is starting. The script downloads the latest version into `~/.stratifio`, with its own Python if you have none, and starts the server.

| To               | Run                                                      |
| ---------------- | -------------------------------------------------------- |
| Stop it          | `Ctrl+C`                                                 |
| Start it again   | `~/.stratifio/start.sh`                                  |
| Update it        | `curl -fsSL https://stratif.io/install.sh \| sh`         |
| Change a setting | Edit `~/.stratifio/.env`, then stop and start the server |

### Options

Write them **right before `sh`**, not before `curl`:

```bash
curl -fsSL https://stratif.io/install.sh | STRATIFIO_PORT=8080 sh
```

| Variable             | Default             | Description                                                                                |
| -------------------- | ------------------- | ------------------------------------------------------------------------------------------ |
| `STRATIFIO_PORT`     | `6870`              | Port to listen on                                                                          |
| `STRATIFIO_HOST`     | `127.0.0.1`         | Address to listen on. See [Open it to others](#open-it-to-others)                          |
| `STRATIFIO_DATA_DIR` | `~/.stratifio/data` | Where connections, the encryption key and the sample are kept                              |
| `STRATIFIO_DIR`      | `~/.stratifio`      | Where to install                                                                           |
| `STRATIFIO_VERSION`  | the latest          | [Version](https://github.com/stratif-io/stratif.io/releases) to install, such as `v0.42.0` |

An update keeps your settings and your connections. It only needs `STRATIFIO_DIR` again, if you changed it.

## With Docker

```bash
docker run --detach --name stratifio --restart unless-stopped \
  --publish 127.0.0.1:6870:8000 --volume stratifio:/data \
  ghcr.io/stratif-io/stratif.io
```

Open [http://localhost:6870](http://localhost:6870). The image runs on `amd64` and `arm64`. Pass [settings](/analytics/configuration/) with `--env`.

To update, get the new image, remove the container and run the same command again. Your data stays in the `stratifio` volume:

```bash
docker pull ghcr.io/stratif-io/stratif.io
docker rm --force stratifio
```

With Docker Compose, download [`docker-compose.yml`](https://github.com/stratif-io/stratif.io/blob/main/docker-compose.yml), then run `docker compose up --detach` and open [http://localhost:9999](http://localhost:9999). Update with `docker compose pull` followed by `docker compose up --detach`.

A warehouse that runs on the same computer is not at `localhost` for a container. Use `host.docker.internal` with Docker Desktop.

## Open it to others

stratif.io has no login: whoever can open it can read the data of every connection. This is why it only listens on your own computer.

To share it with a team, put it behind something that asks people who they are, such as a VPN or a reverse proxy with authentication. Then let the proxy reach it:

- with the script, set `STRATIFIO_HOST=0.0.0.0`
- with Docker, publish the port as `6870:8000` instead of `127.0.0.1:6870:8000`
- with Docker Compose, set `STRATIFIO_BIND=0.0.0.0`

Give stratif.io a database user that can only read. It never needs to write to your warehouse.

## Back up

Everything stratif.io stores is in its data directory: your connections, and the key that decrypts their credentials. Stop the server, then copy `~/.stratifio/data` and `~/.stratifio/.env`, or the content of the Docker volume.

If you set `STRATIFIO_ENCRYPTION_KEY` yourself, keep it too. Without the key, the credentials cannot be read again.

## Go back to an older version

Restore the backup you made before updating, then install the version you had:

```bash
curl -fsSL https://stratif.io/install.sh | STRATIFIO_VERSION=v0.42.0 sh
```

## Uninstall

This deletes your connections too:

```bash
rm -rf ~/.stratifio
```

With Docker: `docker rm --force stratifio`, then `docker volume rm stratifio`.

## If something goes wrong

- **The port is already used** (`address already in use`): choose another one with `STRATIFIO_PORT`.
- **The page says it cannot reach the server**: it may still be starting, which takes up to 20 seconds the first time.
- **Anything else**: set `STRATIFIO_LOG_LEVEL=INFO` in `~/.stratifio/.env` and start it again, or read `docker logs stratifio`. Then [open an issue](https://github.com/stratif-io/stratif.io/issues) with what you see.

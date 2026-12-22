# syntax=docker/dockerfile:1
# One image, one process: the API, which also serves the UI.
# Both build stages run on the builder's own platform: arm64 needs no emulation.

FROM --platform=$BUILDPLATFORM oven/bun:1.3.11-slim AS frontend
WORKDIR /src
COPY package.json bun.lock ./
COPY apps/analytics/package.json apps/analytics/
COPY apps/design-docs/package.json apps/design-docs/
COPY apps/docs/package.json apps/docs/
COPY apps/event-simulator/package.json apps/event-simulator/
COPY packages/design-system/package.json packages/design-system/
RUN bun install --frozen-lockfile --ignore-scripts --filter @stratif-io/analytics
COPY packages/design-system packages/design-system
COPY apps/analytics apps/analytics
RUN bun run build

FROM --platform=$BUILDPLATFORM ghcr.io/astral-sh/uv:0.13.7 AS uv

FROM --platform=$BUILDPLATFORM python:3.13-slim-trixie AS backend
COPY --from=uv /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
ARG TARGETARCH
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project --python-platform \
    "$([ "$TARGETARCH" = arm64 ] && echo aarch64 || echo x86_64)-manylinux_2_28"

FROM python:3.13-slim-trixie
WORKDIR /app
COPY --from=backend /app/.venv .venv
COPY --from=frontend /src/apps/analytics/dist dist
COPY services services
COPY --chmod=755 <<'EOS' /entrypoint
#!/bin/sh
# Volumes written by older versions belong to root. Take them over, then drop
# every privilege: the server never runs as root.
set -e
[ "$(id -u)" = 0 ] || exec "$@"
find /data ! -user 10001 -exec chown 10001:10001 {} +
exec setpriv --reuid=10001 --regid=10001 --clear-groups "$@"
EOS
ARG VERSION=dev
ENV PATH=/app/.venv/bin:$PATH \
    HOME=/tmp \
    PYTHONUNBUFFERED=1 \
    STRATIFIO_VERSION=$VERSION \
    STRATIFIO_HOST=0.0.0.0 \
    STRATIFIO_DATA_DIR=/data \
    STRATIFIO_PRODUCT_DB_URL=sqlite+aiosqlite:////data/stratifio_product.db
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=2m --start-interval=2s \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
ENTRYPOINT ["/entrypoint"]
CMD ["python", "-m", "services.analytics"]

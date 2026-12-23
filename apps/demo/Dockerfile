# syntax=docker/dockerfile:1
# demo.stratif.io: the image that everybody installs, with the interface and the
# data of the demo.
#
#   docker build -t stratifio .
#   docker build -t stratifio-demo:test -f apps/demo/Dockerfile .

ARG IMAGE=stratifio

FROM oven/bun:1.3.11-slim AS frontend
WORKDIR /src
COPY package.json bun.lock bunfig.toml ./
COPY --parents apps/*/package.json packages/*/package.json ./
RUN bun install --frozen-lockfile --ignore-scripts --filter @stratif-io/demo --filter @stratif-io/analytics
COPY packages/design-system packages/design-system
COPY apps/analytics apps/analytics
COPY apps/demo apps/demo
RUN bun run --cwd apps/demo build

FROM $IMAGE AS data
COPY apps/demo/server.py .
RUN STRATIFIO_DATA_DIR=/demo python server.py 100000 730 && chmod -R a+rX /demo

FROM $IMAGE
RUN rm -r dist
COPY --from=frontend /src/apps/demo/dist dist
COPY --from=data /demo /demo
COPY apps/demo/server.py .
ENV STRATIFIO_DATA_DIR=/demo \
    UVICORN_HOST=0.0.0.0 \
    UVICORN_PORT=8020 \
    UVICORN_ACCESS_LOG=false
LABEL org.opencontainers.image.source=https://github.com/stratif-io/stratif.io
HEALTHCHECK --interval=15s --timeout=5s --start-period=2m --start-interval=1s \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8020/api/health', timeout=4)"]
CMD ["uvicorn", "server:app"]

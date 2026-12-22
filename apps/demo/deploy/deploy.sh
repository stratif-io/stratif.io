#!/usr/bin/env bash
# Puts the demo online without a cut: the new container starts next to the old
# one, which leaves only when the new one is healthy. If that never happens, the
# new one is removed, the old one stays, and the deployment fails.
#
#   IMAGE=... VERSION=... apps/demo/deploy/deploy.sh staging|production
#
# DOCKER_HOST says where.
set -euo pipefail
cd "$(dirname "$0")"

case "${1:-}" in
  production) export SUFFIX='' ;;
  staging) export SUFFIX=-stg ;;
  *) echo "usage: IMAGE=... VERSION=... $0 staging|production" >&2 && exit 2 ;;
esac

# The site is in the same project, and its own repository deploys it.
export COMPOSE_PROJECT_NAME="stratifio$SUFFIX" COMPOSE_IGNORE_ORPHANS=1

# Every container of the demo, the one that Pulumi used to create included.
containers() {
  docker ps --all --quiet --no-trunc \
    --filter "name=^(stratifio$SUFFIX-demo-[0-9]+|stratifio-demo$SUFFIX)$"
}

healthy() {
  local state
  for _ in $(seq 90); do
    state=$(docker inspect --format '{{.State.Health.Status}} {{.RestartCount}}' "$1")
    case $state in "healthy 0") return ;; *" 0") sleep 1 ;; *) return 1 ;; esac
  done
  return 1
}

docker compose pull --quiet --policy missing
old=$(containers)
count=$(docker compose ps --all --quiet demo | wc -l)
docker compose up --detach --no-recreate --scale "demo=$((count + 1))"
new=$(containers | grep -vxF "$old")

if ! healthy "$new"; then
  docker logs --tail 50 "$new"
  # A process that the system kills writes nothing. 132: the processor does not
  # know an instruction of a package. 137: not enough memory.
  code=$(docker events --since 5m --until "$(($(date +%s) + 2))" --filter "container=$new" \
    --filter event=die --format '{{.Actor.Attributes.exitCode}}' | tail -n 1)
  docker rm --force "$new"
  echo "::error::The demo did not start${code:+ (exit code $code)}: the previous version stays online"
  exit 1
fi

# shellcheck disable=SC2086 # one word per container
[ -z "$old" ] || { docker stop -t 30 $old && docker rm $old; }
docker image prune --all --force \
  --filter label=org.opencontainers.image.source=https://github.com/stratif-io/stratif.io

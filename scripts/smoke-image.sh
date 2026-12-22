#!/bin/sh
# Starts an image as a new user would, and checks that it shows data:
#
#   scripts/smoke-image.sh IMAGE [EXPECTED_VERSION]
set -eu
image=$1
version=${2:-dev}

container=$(docker run --detach --publish 127.0.0.1::8000 "$image")
finish() {
  [ "$1" = 0 ] || docker logs --tail 50 "$container"
  docker rm --force --volumes "$container" > /dev/null
}
trap 'finish $?' EXIT
url=http://$(docker port "$container" 8000)

check() { printf '%s... ' "$1"; shift; "$@" > /dev/null && echo ok; }
healthy() { [ "$(docker inspect --format '{{.State.Health.Status}}' "$container")" = healthy ]; }
wait_healthy() { for _ in $(seq 90); do healthy && return; sleep 1; done; return 1; }
page() { curl -fsS "$url/" | grep '<div id="root">'; }
running_version() { curl -fsS "$url/api/health" | grep "\"$version\""; }
sample() {
  connection=$(curl -fsS "$url/api/connections/" | sed 's/^\[{"id":"\([^"]*\)".*/\1/')
  curl -fsS "$url/api/events/top?connection_id=$connection" | grep '"count":[1-9]'
}
not_root() { [ "$(docker exec "$container" stat -c %u /proc/1)" != 0 ]; }

check "starts" wait_healthy
check "is version $version" running_version
check "serves the interface" page
check "answers a question about the sample data" sample
check "does not run as root" not_root
docker restart "$container" > /dev/null
url=http://$(docker port "$container" 8000)
check "restarts" wait_healthy
check "still has its data" sample

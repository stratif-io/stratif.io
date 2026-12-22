#!/bin/sh
# Entry point of the image. Volumes written by older versions belong to root.
# Take them over, then drop every privilege: the server never runs as root.
set -e
[ "$(id -u)" = 0 ] || exec "$@"
find /data ! -user 10001 -exec chown 10001:10001 {} +
exec setpriv --reuid=10001 --regid=10001 --clear-groups "$@"

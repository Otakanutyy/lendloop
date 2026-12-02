#!/bin/sh
set -eu

if [ "${LENDLOOP_BOOTSTRAP:-true}" = "true" ]; then
  node /lendloop/bootstrap.mjs
fi

exec /docker-entrypoint.sh "$@"

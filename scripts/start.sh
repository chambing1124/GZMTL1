#!/usr/bin/env bash
set -eu
if ! command -v node >/dev/null || (( $(node -p "process.versions.node.split('.')[0]") < 24 )); then
  echo 'Node.js 24 or newer is required.' >&2
  exit 1
fi
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
exec node "$root/server/scripts/start-local.mjs" "$@"

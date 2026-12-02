#!/usr/bin/env bash
set -eu
app_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
unset ELECTRON_RUN_AS_NODE
exec "${PINK_STAGE_NODE:-node}" "$app_root/run-desktop.mjs" "$@"

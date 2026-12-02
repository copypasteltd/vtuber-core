#!/usr/bin/env bash
set -eu
app_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec "${PINK_STAGE_NODE:-node}" "$app_root/../../scripts/setup.mjs" "$@"

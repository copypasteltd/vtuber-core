#!/usr/bin/env bash
set -eu
app_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$app_root"
exec "${PINK_STAGE_NODE:-node}" node_modules/prettier/bin/prettier.cjs --write server.mjs state.mjs web/*.mjs web/*.css web/*.html tests/*.mjs check-syntax.mjs

#!/usr/bin/env bash
# Headless gdUnit4 run. Usage: tools/test.sh [extra runner args]; default runs res://test.
# Exits non-zero on failure. On a clean clone (no .godot/) it first builds the
# script class cache, which gdUnit4's runner needs.
set -u
cd "$(dirname "$0")/.."
export GODOT_BIN="${GODOT_BIN:-$(command -v godot)}"
if [ ! -f .godot/global_script_class_cache.cfg ]; then
  "$GODOT_BIN" --headless --editor --quit >/dev/null 2>&1 || true
fi
if [ $# -eq 0 ]; then set -- -a res://test; fi
exec bash addons/gdUnit4/runtest.sh -c "$@"

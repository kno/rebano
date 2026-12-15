#!/usr/bin/env bash
# Headless gdUnit4 run.
# Usage: tools/test.sh [extra runner args]   (default runs res://test)
# Requires Godot 4: install it or point GODOT_BIN at the binary; with no Godot
# found it prints an error to stderr and exits 2.
# On a clean clone (no .godot/) it first builds the script class cache, which
# gdUnit4's runner needs; if that build fails its output is printed to stderr
# and the script exits non-zero. Otherwise it returns the runner's exit code.
set -u
cd "$(dirname "$0")/.."
GODOT_BIN="${GODOT_BIN:-$(command -v godot || true)}"
if [ -z "$GODOT_BIN" ]; then
  echo "error: Godot not found. Install Godot 4 or set GODOT_BIN=/path/to/godot." >&2
  exit 2
fi
export GODOT_BIN
if [ ! -f .godot/global_script_class_cache.cfg ]; then
  if ! out=$("$GODOT_BIN" --headless --editor --quit 2>&1); then
    echo "error: class-cache bootstrap failed ('$GODOT_BIN --headless --editor --quit'); output:" >&2
    echo "$out" >&2
    exit 1
  fi
fi
if [ $# -eq 0 ]; then set -- -a res://test; fi
exec bash addons/gdUnit4/runtest.sh -c "$@"

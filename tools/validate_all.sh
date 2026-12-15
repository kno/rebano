#!/usr/bin/env bash
# Opt-in slow check (minutes; not part of tools/test.sh): runs tools/validate.gd with --seeds 1
# on every level in Levels.PATHS and fails if any is unsolvable (or cannot be validated).
# Usage: tools/validate_all.sh      Needs Godot 4 (GODOT_BIN or `godot` on PATH).
set -u
cd "$(dirname "$0")/.."
GODOT_BIN="${GODOT_BIN:-$(command -v godot || true)}"
if [ -z "$GODOT_BIN" ]; then
  echo "error: Godot not found. Install Godot 4 or set GODOT_BIN=/path/to/godot." >&2
  exit 2
fi
paths=$(grep -o 'res://levels/level_[0-9]*\.tres' levels/levels.gd)
if [ -z "$paths" ]; then echo "error: no levels found in levels/levels.gd" >&2; exit 2; fi
failed=0
for p in $paths; do
  "$GODOT_BIN" --headless -s tools/validate.gd -- "$p" --seeds 1 | grep -E '^(Level|Dogs):'
  rc=${PIPESTATUS[0]}
  if [ "$rc" -ne 0 ]; then echo "FAIL ($rc): $p"; failed=1; fi
done
if [ "$failed" -ne 0 ]; then echo "validate_all: FAILED"; exit 1; fi
echo "validate_all: all levels solvable"

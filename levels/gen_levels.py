#!/usr/bin/env python3
"""Authoring helper: writes levels/level_NN.tres from the compact specs in level_specs.py.

Usage: python3 levels/gen_levels.py [--out DIR] [N ...]   (no N = all; DIR defaults to levels/).
Then validate (see README).
"""
import os
import sys

from level_specs import LEVELS

# Pen position per colour: on the field edge, away from the dog gates (y 1070) and the sheep.
COLOURS = {"C": "coral", "S": "sky", "L": "lime"}
PENS = {"coral": (70, 600), "sky": (650, 600), "lime": (360, 130)}


def tres(title, seed, sheep, lanes, hedges=(), jumps=0, gates=(), mud=(), stones=0, whistles=0, pens=None):
    count = {}
    for colour, _x, _y in sheep:
        count[colour] = count.get(colour, 0) + 1
    out = [
        '[gd_resource type="Resource" script_class="LevelDef" format=3]', "",
        '[ext_resource type="Script" path="res://sim/level_def.gd" id="1_xsp1e"]', "",
        "[resource]", 'script = ExtResource("1_xsp1e")', f'title = "{title}"', f"seed = {seed}",
    ]
    items = [f'{{\n"colour": "{c}",\n"id": {i},\n"pos": Vector2({x:g}, {y:g})\n}}' for i, (c, x, y) in enumerate(sheep)]
    out.append("sheep = Array[Dictionary]([" + ", ".join(items) + "])")
    pen_pos = pens or PENS
    items = [
        f'{{\n"capacity": {n},\n"colour": "{c}",\n"position": Vector2({pen_pos.get(c, PENS[c])[0]}, {pen_pos.get(c, PENS[c])[1]})\n}}'
        for c, n in count.items()
    ]
    out.append("pens = Array[Dictionary]([" + ", ".join(items) + "])")
    for colour, n in count.items():
        if sum(lane.count(k) for lane in lanes for k, v in COLOURS.items() if v == colour) != n:
            raise ValueError(f"{title}: need exactly one dog per {colour} sheep")
    # lanes: one string per lane, front dog first ("CS" = coral in front of sky). One dog per sheep.
    items = []
    for li, lane in enumerate(lanes):
        gx = round(70 + 580 * (li + 0.5) / len(lanes), 1)
        for ch in lane:
            items.append(f'{{\n"colour": "{COLOURS[ch]}",\n"gate": Vector2({gx:g}, 1070),\n"lane": {li}\n}}')
    out.append("dogs = Array[Dictionary]([" + ", ".join(items) + "])")
    if hedges:
        out.append("hedges = Array[Rect2]([" + ", ".join(f"Rect2({x:g}, {y:g}, {w:g}, {h:g})" for x, y, w, h in hedges) + "])")
    # mud: [(x, y, w, h)] -> LevelDef.mud; rects that slow the sheep whose centre is inside (never solid,
    # never block sight). Emitted between hedges and jump, matching the LevelDef property order.
    if mud:
        out.append("mud = Array[Rect2]([" + ", ".join(f"Rect2({x:g}, {y:g}, {w:g}, {h:g})" for x, y, w, h in mud) + "])")
    if jumps:
        out.append(f"jumps = {jumps}")
    # gates: [(x, y, w, h, on)] -> LevelDef.gates [{rect, on}]; closed doors that open on a release
    # colour or a tick count (LevelSim). Keys alphabetical like the other entries.
    if gates:
        items = [f'{{\n"on": "{on}",\n"rect": Rect2({x:g}, {y:g}, {w:g}, {h:g})\n}}' for x, y, w, h, on in gates]
        out.append("gates = Array[Dictionary]([" + ", ".join(items) + "])")
    # stones/whistles: power-up charges (LevelDef.stones/whistles -> LevelSim.throw_stone / LevelSim.whistle).
    # Emitted after gates, matching the LevelDef property order; omitted (default 0) when not set.
    if stones:
        out.append(f"stones = {stones}")
    if whistles:
        out.append(f"whistles = {whistles}")
    return "\n".join(out) + "\n"


def main(argv):
    out_dir = os.path.dirname(os.path.abspath(__file__))
    args = list(argv)
    if "--out" in args:
        at = args.index("--out")
        if at + 1 >= len(args):
            print("error: --out needs a directory", file=sys.stderr)
            return 2
        out_dir = args[at + 1]
        del args[at:at + 2]
    try:
        nums = [int(a) for a in args] or sorted(LEVELS)
        for num in nums:
            path = os.path.join(out_dir, f"level_{num:02d}.tres")
            with open(path, "w", encoding="utf-8") as f:
                f.write(tres(*LEVELS[num]))
    except (ValueError, KeyError, OSError) as e:
        print(f"error: {e!r}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

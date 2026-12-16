# Rebaño

A mobile puzzle game built with Godot 4 (GDScript), portrait 720x1558 (the 390x844 proposal x1.846). Dogs wait in lanes (columns at the bottom, queued in order, possibly of mixed colours); only the front dog of each lane can be tapped. A dog herds exactly ONE sheep: the nearest sheep of its colour that it can see into its pen, then leaves and the next dog of its lane advances. Every other sheep flees from it and the field rearranges. There is exactly one dog per sheep of each colour, so you win when the field is empty and you lose as soon as a colour has fewer dogs left than sheep on the field. Long-press a dog (hold) to see what it sees: the field zone its gate cannot see (sight is a straight line from the gate to the sheep's centre, blocked by hedges) is shaded black (~0.45), the gate is marked, and the sheep of its colour get a bright ring when seen or a dimmed red dashed ring when a hedge hides them; release to go back to normal. When the game is lost by blocking (no front dog sees a sheep of its colour) and front dogs remain, the field shows the same shadow for each of them, changing every second, and the bench frames the dog being shown; losing for lack of dogs of a colour shows no shadow. The end message is a band under the header so the field stays visible. A refused tap (dog sees no sheep) shakes the dog and, on mobile, vibrates 60 ms; Opciones (start screen) has a "Vibración: Sí/No" switch (default on) saved in `user://settings.cfg` by `levels/settings.gd` (`Settings`). The Android export enables the `VIBRATE` permission.

The previous Pixi version is archived at tag `pixi-final`.

## Visual kit and resolution

The look follows the "Juego de ovejas y perros pastores" proposal, kept in `design/propuesta-ovejas/` (HTML sources, `canvas.json`, `shots/`). `scenes/ui/kit.gd` (`Kit`) holds its exact palette (Pradera, Arbusto, Madera, Crema, Acento, Tinta, Rojo, Azul, Verde; `Palette` reads it), the bundled fonts (`assets/fonts/`: Fredoka for titles, Nunito for text, variable TTFs, OFL licences next to them; weights via `Kit.title_font(w)` / `Kit.text_font(w)`) and the art loader. Teams are colour + symbol: coral = red circle, sky = blue square, lime = green triangle. Art is SVG in `assets/art/` (`sheep_*`, `dog_*` with cushion, `pen_*` with gate stick, `hedge_long`, `hedge_round`, `meadow`), imported at 3x (meadow 2x); sheep and dogs face right and flip horizontally instead of rotating.

The viewport is 720x1558 (stretch `canvas_items`/`keep`, portrait). Sim coordinates and `levels/*.tres` are unchanged: `FieldView` sits at `(0, FieldView.OFFSET)` with `OFFSET = 100`, so the sim field (70,130)-(650,1070) is drawn at y 230-1170 (proposal: top pens y~233, bench from y~1226). Use `FieldView.to_screen` / `to_sim` to convert; the bench and HUD live in screen coordinates.

### Game screen (header, bench, gates)

Positions are the proposal's (`Main.dc.html`) x `Kit.SCALE`. The header (`Hud`) is three cream cards (`Cards.card`: 3px ink border, radius 18, 5px drop shadow): "NIVEL n", "OVEJAS n" (sheep icon, pending sheep) and the gear that opens the pause menu (cream card, green "Continuar", cream "Reiniciar"/"Salir"); `Hud.HEADER_HEIGHT` (192) is where the end overlay band starts. The bench (`DogBench`) is a wooden panel from y 1226 to the bottom: per lane a sand card (`Cards.lane_card`) with the front dog big on its coloured cushion and, below, dark wood tiles (#6B4326) with the next dogs, up to three dogs visible (a lane of three gets two thinner tiles so the third fits above the screen's bottom; lanes of one or two dogs have the proposal's 68x48 tile) and a "+N" badge for more. The lane cards use the proposal's 94 px pitch, centred (4 lanes = the design). Tap zone of the front dog = the proposal's button (card + gate, y 638-780 in proposal pixels); hold, shake + grey when refused, "1º/2º" order badge and the Acento halo of the dog whose sight is shown are kept. "¡Toca un perro!" shows only until the first tap.

Lane gates (`GateArt`, `scenes/ui/gate_art.gd`): the strip over the cards is, per lane, an uncoloured wooden gate (two striped leaves with hinge plates, a latch post in the middle, posts between lanes). A gate is open (leaves swing up 105 degrees in 0.25 s) while its lane's dog is out on the field and closes in 0.25 s when it is back: `GateArt.is_open(snapshot, dogs, lane)` is pure (`snapshot["active"]` belongs to that lane) and `DogBench._process` eases each gate on frame time, so the sim and its determinism are untouched.

### Level list and design rules

Levels are authored in `levels/level_specs.py` and written with `python3 levels/gen_levels.py [N ...]` (pens/gates use fixed positions; one `.tres` per level). `gen_levels.py --out DIR` writes to another directory; a test checks the committed `.tres` equal the generator output (skipped if `python3` is missing). Validate every level after editing (below); `tools/validate_all.sh` (opt-in, ~3.5 min, not in `tools/test.sh`) runs `validate.gd --seeds 1` on every level in `Levels.PATHS` and fails if any is unsolvable.

| N | Title | Dogs | Lanes | Colours | Hedges | Winning orders (seed 1) |
|---|-------|------|-------|---------|--------|------|
| 1 | Primer perro | 4 | 2 | 2 | 0 | 6/6 (100%) |
| 2 | Dos de un color | 5 | 3 | 2 | 1 | 18/21 (86%) |
| 3 | Un seto | 6 | 3 | 3 | 1 | 46/57 (81%) |
| 4 | Tras la valla | 6 | 3 | 3 | 1 | 31/34 (91%) |
| 5 | Cada perro a lo suyo | 6 | 3 | 3 | 1 | 40/55 (73%) |
| 6 | Un pasillo | 7 | 3 | 3 | 2 | 54/77 (70%) |
| 7 | Pasto escondido | 7 | 3 | 3 | 1 | 52/93 (56%) |
| 8 | Rodear el seto | 8 | 3 | 3 | 1 | 115/229 (50%) |
| 9 | Dos setos | 8 | 4 | 3 | 2 | 100/200 (50%) |
| 10 | El laberinto | 8 | 4 | 3 | 2 | 98/921 (11%) |

- A dog that sees no sheep of its colour from its gate cannot go out: it is shown dimmed and, when tapped, shakes and nothing changes (`act` returns reason `no_target`); a queued dog is checked again when its turn comes and, if it sees none, is skipped (`dog_skipped`) and stays unused. A dog is never spent without a target. If nothing is out or queued and no front dog sees a sheep of its colour while sheep remain, the level is lost ("Ningún perro puede ver las ovejas que quedan"). Move other dogs first to reorganise the field.
- Tight counts: per colour, dogs == sheep == pen capacity (no spare dogs; a missed sheep loses that colour).
- Order matters through the lane queues (which colours sit behind which) and, with hedges hiding sheep from a gate, through which sheep each dog can reach; the ratio column is won/valid orders (only actions that a dog with a visible sheep can take are explored; L1 is trivial by design).
- At most 8 dogs/sheep per level (validator limit `MAX_DOGS`; lanes cut the number of orders); hedges inside the field, away from gates and pens, thicker than ~8 units.
- Targets: win ratio roughly decreases with the level (L1 100%, L2-9 50-91%, L10 11%) and every level keeps at least one winning order; every level solvable with seed 1 and sensitive orders <= 10% with `--seeds 3`.

## Validator (`sim/level_validator.gd`, `tools/validate.gd`)

```
godot --headless -s tools/validate.gd -- levels/level_01.tres [--seeds N] [--list]
```

To validate a level run it with `--seeds 3` (8 dogs take well under a minute with lanes) and check `solvable: true`, the win ratio and `sensitive orders` <= 10%.

Plays every release order of the level's dogs (an order = a permutation of bench indices; each dog goes out after the previous one left, like the queue) and prints dogs, orders, orders won, win ratio, solvable, an example winning order, wins per first dog and elapsed time. `--seeds N` re-runs all orders with the level seed replaced by seed+k and reports how many orders change outcome across seeds (`sensitive orders`: wins depend on flock noise, not only on the order). `--list` prints every order with WIN/LOSE and sheep penned. Exit code: 0 solvable, 1 not solvable, 2 bad input. Up to 8 dogs.

API: `LevelValidator.new().validate(level_def_or_sim_dict, {seeds = 1}) -> Dictionary` (`dogs`, `orders_total`, `orders_won`, `win_ratio`, `solvable`, `example_order`, `wins_by_first_dog`, `outings`, `orders`, `elapsed_ms`; with seeds > 1 also `sensitive_orders`, `sensitive_ratio`, `won_by_seed`). It walks the permutation tree depth-first on one `LevelSim`, restoring the parent state with `LevelSim.duplicate_state()` / `restore(state)` after each outing, and stops a branch once the level is won or lost.

Visual check: `godot --path . --write-movie /tmp/x/f.png --fixed-fps 60 --quit-after 1100 -- --demo` (the demo releases the front dogs; the end overlay shows near frame 1000).

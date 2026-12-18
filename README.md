# Rebaño

A mobile puzzle game built with Godot 4 (GDScript), portrait 720x1558 (the 390x844 proposal x1.846). Dogs wait in lanes (columns at the bottom, queued in order, possibly of mixed colours); only the front dog of each lane can be tapped. A dog herds exactly ONE sheep: the nearest sheep of its colour that it can see into its pen, then leaves and the next dog of its lane advances. Every other sheep flees from it and the field rearranges. There is exactly one dog per sheep of each colour, so you win when the field is empty and you lose as soon as a colour has fewer dogs left than sheep on the field. Long-press a dog (hold) to see what it sees: the field zone its gate cannot see (sight is a straight line from the gate to the sheep's centre, blocked by hedges) is shaded black (~0.45), the gate is marked, and the sheep of its colour get a bright ring when seen or a dimmed red dashed ring when a hedge hides them; release to go back to normal. When the game is lost by blocking (no front dog sees a sheep of its colour) and front dogs remain, the field shows the same shadow for each of them, changing every second, and the bench frames the dog being shown; losing for lack of dogs of a colour shows no shadow. The end message is a band under the header so the field stays visible. A refused tap (dog sees no sheep) shakes the dog and, on mobile, vibrates 60 ms; Opciones (start screen) has a "Vibración: Sí/No" switch (default on) saved in `user://settings.cfg` by `levels/settings.gd` (`Settings`). The Android export enables the `VIBRATE` permission.

The previous Pixi version is archived at tag `pixi-final`.

## Capturas

![Pantalla de inicio](screenshots/01-inicio.png) — Pantalla de inicio con el título y el botón de jugar.

![Selector de niveles](screenshots/02-niveles.png) — Selector de niveles con las estrellas conseguidas por nivel.

![Campo de juego](screenshots/03-campo.png) — Campo con rediles, ovejas y banzo de perros.

![Perro sostenido](screenshots/04-sombra.png) — Perro sostenido: zona invisible sombreada y anillos de visión.

![Menú de pausa](screenshots/05-pausa.png) — Menú de pausa con los sliders de Música y Efectos.

![Modal de victoria](screenshots/06-victoria.png) — Modal de victoria con las estrellas del nivel.

![Carga web](screenshots/07-web-carga.png) — Pantalla de carga web con fondo crema, logo y barra de progreso.

## Visual kit and resolution

The look follows the "Juego de ovejas y perros pastores" proposal, kept in `design/propuesta-ovejas/` (HTML sources, `canvas.json`, `shots/`). `scenes/ui/kit.gd` (`Kit`) holds its exact palette (Pradera, Arbusto, Madera, Crema, Acento, Tinta, Rojo, Azul, Verde; `Palette` reads it), the bundled fonts (`assets/fonts/`: Fredoka for titles, Nunito for text, variable TTFs, OFL licences next to them; weights via `Kit.title_font(w)` / `Kit.text_font(w)`) and the art loader. Teams are colour + symbol: coral = red circle, sky = blue square, lime = green triangle. Art is SVG in `assets/art/` (`sheep_*`, `dog_*` with cushion, `pen_*` with gate stick, `hedge_long`, `hedge_round`, `meadow`), imported at 3x (meadow 2x); sheep and dogs face right and flip horizontally instead of rotating.

The viewport is 720x1558 (stretch `canvas_items`/`keep`, portrait). Sim coordinates and `levels/*.tres` are unchanged: `FieldView` sits at `(0, FieldView.OFFSET)` with `OFFSET = 100`, so the sim field (70,130)-(650,1070) is drawn at y 230-1170 (proposal: top pens y~233, bench from y~1226). Use `FieldView.to_screen` / `to_sim` to convert; the bench and HUD live in screen coordinates.

### Game screen (header, bench, gates)

Positions are the proposal's (`Main.dc.html`) x `Kit.SCALE`. The header (`Hud`) is three cream cards (`Cards.card`: 3px ink border, radius 18, 5px drop shadow): "NIVEL n", "OVEJAS n" (sheep icon, pending sheep) and the gear that opens the pause menu (cream card, green "Continuar", cream "Reiniciar"/"Salir"); `Hud.HEADER_HEIGHT` (192) is where the end overlay band starts. The bench (`DogBench`) is a wooden panel from y 1226 to the bottom: per lane a sand card (`Cards.lane_card`) with the front dog big on its coloured cushion and, below, dark wood tiles (#6B4326) with the next dogs, up to three dogs visible (a lane of three gets two thinner tiles so the third fits above the screen's bottom; lanes of one or two dogs have the proposal's 68x48 tile) and a "+N" badge for more. The lane cards use the proposal's 94 px pitch, centred (4 lanes = the design). Tap zone of the front dog = the proposal's button (card + gate, y 638-780 in proposal pixels); hold, shake + grey when refused, "1º/2º" order badge and the Acento halo of the dog whose sight is shown are kept. "¡Toca un perro!" shows only until the first tap.

Lane gates (`GateArt`, `scenes/ui/gate_art.gd`): the strip over the cards is, per lane, an uncoloured wooden gate (two striped leaves with hinge plates, a latch post in the middle, posts between lanes). A gate is open (leaves swing up 105 degrees in 0.25 s) while its lane's dog is out on the field and closes in 0.25 s when it is back: `GateArt.is_open(snapshot, dogs, lane)` is pure (`snapshot["active"]` belongs to that lane) and `DogBench._process` eases each gate on frame time, so the sim and its determinism are untouched.

### Victory, stars and loss

The victory modal (`Hud`, proposal `Victoria.dc.html`) dims the field with confetti strips and shows a cream card: three stars that pop in one by one, "¡Nivel N completado!", "Las N ovejas están en su corral", one summary card per colour with its sheep and its symbol pill, green "Siguiente nivel" and cream "Repetir nivel", and the dog on its cushion below.

Stars are earned by game time (user choice: "Por tiempo de partida"): the timer starts at the first accepted release and stops at the win, paused while the menu is open (`game.gd` `_play_ticks`, counted in `_physics_process` ticks). Thresholds per level come from `Stars.par(dogs)`: 3 stars under `5 + 4.5·dogs` seconds, 2 under `12 + 9·dogs`, 1 above (calibrated by `tools/calibrate_stars.gd` against the validator's example order, whose sim minima run 1.2-5.9 s across the twenty solvable levels (the two charge-required levels win in ~2.2 s once the stone lands, still far under their 3-star par)). `Stars.for_time(seconds, dogs)` is pure. The best stars per level persist in `StarSave` (`user://rebano.stars.cfg`, best-of, tolerant of missing or corrupt files) and show in the level select.

The loss overlay keeps the same card style as a compact band under the header ("Perdido", the reason, green "Reintentar") so the field and its sight shadow stay visible.

Sheep are drawn at 68 px (`SheepArt.FIELD_PX`, simulation untouched) and flip with a mirrored transform: `SheepArt.flip_scale` / `SheepArt.local_rect` are the pure geometry (`draw_team` applies the mirror with `draw_set_transform`; a negative-width rect would draw displaced).

## Architecture rule

**the simulation never draws and the renderer never decides.** The simulation (`sim/`) is plain GDScript (`RefCounted`, no scene nodes), fixed-timestep, seeded RNG, fully deterministic (no Godot physics engine). Scenes only read its state and draw it.

## Open and run

- Requires Godot 4.8 (`godot` on PATH).
- Editor: `godot -e --path .` (or open `project.godot` in Godot).
- Run: `godot --path .`

## iOS build (sideload via AltStore/Sideloadly)

- The `iOS` preset in `export_presets.cfg` exports the Xcode project only (`application/export_project_only=true`, `application/product_name="Rebano"`, `application/bundle_identifier="com.rebano.game"`, `application/app_store_team_id` = the personal team): `mkdir -p build/ios && godot --headless --export-release "iOS" build/ios/`.
- Godot 4.8 leaves the product name empty in the generated project, so after exporting rename `.xcodeproj` → `Rebano.xcodeproj`, `.xcframework` → `godot.xcframework` and `.pck` → `Rebano.pck` (and the pbxproj refs), then patch: target `name`/`PRODUCT_NAME`/`EXECUTABLE_NAME` = Rebano, `SWIFT_OBJC_BRIDGING_HEADER` and `INFOPLIST_FILE` = `$(SRCROOT)/…`, `path = "/dylibs"` → `dylibs`, drop the empty root-group `path = ""`.
- Unsigned build: `xcodebuild -project Rebano.xcodeproj -target Rebano -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' SYMROOT=DIR OBJROOT=DIR CODE_SIGNING_ALLOWED=NO CODE_SIGN_IDENTITY= CODE_SIGN_STYLE=Manual build`.
- The xcframeworks are static (linked into the executable), so nothing is embedded; pack `Payload/Rebano.app` into `build/rebano-ios.ipa` and delete a stale ipa first (zip updates entries instead of removing them).
- Install on the iPhone with AltStore or Sideloadly signing with the user's Apple ID; a free account expires after 7 days (AltStore re-signs while it runs) and the profile must be trusted in Settings → General → VPN & Device Management.

## Web build (GitHub Pages)

- The `Web` preset exports with the **nothreads** template (`variant/thread_support=false`), so no SharedArrayBuffer and no special headers: any static host works, including GitHub Pages.
- `mkdir -p build/web && godot --headless --export-release "Web" build/web/index.html`; test locally with `python3 -m http.server` inside `build/web`.
- Safari/iOS web cannot decode Ogg Vorbis, so the web build loads MP3 renders of the same CC0 assets (`assets/audio/web/`), chosen by `Audio` when `OS.has_feature("web")`; the music keeps its first-touch resume for browser autoplay policies.
- The Pages branch (`gh-pages`) carries only the exported web files; each release re-exports and force-pushes it.

## Audio

The `Audio` autoload (`scenes/audio.gd`) owns two buses, `Music` and `SFX`: a looping CC0 bed
(`assets/audio/music/fire.ogg`, a 64 s calming loop) plus one-shots for tap (pressing a dog card),
release (an accepted release), pen (a sheep penned), win and lose. The pause menu carries
Música/Efectos sliders (linear 0-1) persisted in `user://audio.cfg` through the same tolerant
save pattern as `Settings`. Every asset is CC0 1.0 with its source recorded in
`assets/audio/CREDITS.md`; a dog bark was left out of this first pass on purpose: the only CC0
recording found is a 33 s take with no silence gaps to cut a bark from.

## Tests (headless)

```bash
tools/test.sh                               # whole suite (res://test)
tools/test.sh -a res://test/smoke_test.gd   # a single file
```

Wraps the gdUnit4 command-line runner and exits non-zero on failure. Reports go to `reports/` (git-ignored).

Clean clone: gdUnit4's runner needs Godot's script class cache, which lives in the git-ignored `.godot/`. If `.godot/global_script_class_cache.cfg` is missing, `tools/test.sh` first runs `godot --headless --editor --quit` to build it, then runs the tests and returns their exit code.

Vendored gdUnit4: **v6.2.3** (`addons/gdUnit4`), from https://github.com/godot-gdunit-labs/gdUnit4/releases/tag/v6.2.3.

## Layout

- `sim/` — pure simulation (no drawing)
- `scenes/` — scenes and rendering: `main.tscn` (project main scene, instances `game/game.tscn`), `game/` (the real game: `game.gd` ticks the sim and publishes its snapshot; `field_view.gd` draws sheep/dog/pens; `bench.gd` (`DogBench`) draws the dog bench and turns taps/long-press into signals; `hud.gd` banner, progress and won/lost overlay), `sandbox/` (throwaway viewer, still used by `tools/measure_pace.gd`)
- `levels/` — handmade levels as `LevelDef` resources (`level_NN.tres`)
- `tools/` — utilities (`test.sh`, `validate_all.sh`, `measure_pace.gd`, `validate.gd`)
- `test/` — gdUnit4 suites
- `addons/gdUnit4/` — test framework
- `odd/` — specs and tasks

## Sim API (`sim/`)

- `Sheep` (`sim/sheep.gd`): `id: int`, `colour: String`, `position: Vector2`, `velocity: Vector2`.
- `Flock` (`sim/flock.gd`): `Flock.new(field: Rect2, seed: int)`, `add_sheep(id, colour, pos) -> Sheep`, `step(threats: Array[Vector2])`, `sheep: Array[Sheep]`.
  - `step()` advances exactly one fixed timestep (`Flock.DT` = 1/60 s). Field and positions are in logical units.
  - Behaviour: separation, cohesion, alignment, seeded wander, flee from every threat within `FEAR_RADIUS` (stronger when closer), speed cap, hard `MIN_DISTANCE` between sheep, sheep clamped inside the field. All tunables are constants at the top of `sim/flock.gd`.
  - Deterministic: same seed, same sheep (same insertion order) and same threat sequence give bit-identical state. The only randomness is the flock's own `RandomNumberGenerator`.
  - Neighbour lookup uses a uniform grid (cell = `NEIGHBOR_RADIUS`) with preallocated buffers; 200 sheep × 600 steps takes about 1.1 s headless.
- `Dog` (`sim/dog.gd`): `colour`, `capacity` (always 1: one sheep per outing), `lane`, `gate` (entry point on the field edge). `Pen` (`sim/pen.gd`): `colour`, `capacity`, `position` (opening on the field edge); one pen per colour.
- `LevelSim` (`sim/level_sim.gd`): `LevelSim.new({field: Rect2, seed: int, sheep: [{id, colour, pos}], pens: [Pen], dogs: [Dog], hedges: [Rect2] (optional)})`; the dog order in `dogs` is the bench.
  - Hedges: static axis-aligned rectangles inside the field. **Sight**: a dog only picks (and `preview` only lists) sheep of its colour whose gate→sheep-centre segment touches no hedge (sheep size ignored). **Solid**: after each `Flock.step` a sheep strictly inside a hedge is moved to its nearest edge and loses the velocity component into it; the dog is pushed out the same way and, when a hedge blocks the straight path to its drive point, heads for the best visible corner of the hedge (grown by `HEDGE_MARGIN`) and re-plans from there; the drive cap still ends every outing. Hedges are level data, so `duplicate_state`/`restore` and the validator need nothing extra.
  - `act(bench_index) -> {accepted, events, reason}`: releases that dog, or, if a dog is already out, **queues** it (event `dog_queued` with `position` in the queue, 1 = next). Rejected (`bad_index`, `not_playing`, `dog_used`, `dog_queued`) leaves the state untouched. When the active dog leaves, the next queued dog is released automatically in the same tick (event `dog_released`), picking its sheep at that moment; the queue is dropped if the field is empty. On release the dog picks, once, the sheep of its colour it can see from its gate (`_sees`: the segment from the gate to the sheep's centre must not touch a hedge; sheep it cannot see stay on the field), nearest first, up to `min(dog capacity, pen remaining capacity)`.
  - `tick() -> events`: one tick = `SUBSTEPS` (8) fixed `Flock` steps, so sim time runs 8x faster than the 60 fps wall clock (pace: a typical sandbox outing is ~3 s, was ~27 s; measure with `godot --headless -s tools/measure_pace.gd`). Per sub-step the dog (speed `DOG_SPEED` = 300) stands `DRIVE_OFFSET` behind the picked sheep closest to the pen, on the far side from the pen, and is a threat to **all** sheep through `Flock.step`, so others are displaced. A picked sheep within `PEN_RADIUS` of its pen is removed from the field and counted. When none are left (or after `DRIVE_MAX_STEPS`) the dog walks back to its gate (at most `LEAVE_MAX_STEPS`) and becomes inactive, so an outing always ends within `DRIVE_MAX_STEPS` (300) `+ LEAVE_MAX_STEPS` (75) ticks, about 6 s at 60 fps. Caps count ticks.
  - `status()`: `playing` (also while the queue is non-empty) / `won` (field empty) / `lost` (no dog is out, none queued and no unused dog has pen room and a sheep of its colour left). `progress()`: penned / total. `preview(i)`: ids the dog would take if released now, also for a queued dog (empty if it is used or the level is over), no mutation. `run_to_rest()`: ticks until no dog is out and the queue is drained (bounded). `snapshot()`: full observable state, for determinism checks.
  - Events (Dictionaries with `type`): `dog_queued`, `dog_released`, `sheep_penned`, `dog_left`, `won`, `lost`.

## Levels (`levels/`, `sim/level_def.gd`)

`LevelDef` is a plain-data `Resource`: `title`, `field: Rect2`, `seed`, `sheep: [{id, colour, pos}]`, `pens: [{colour, capacity, position}]`, `dogs: [{colour, lane, gate}]` (within a lane the array order is the queue, first = front; capacity is always 1), `hedges: Array[Rect2]` (default empty; keep them inside the field, away from gates and pens, thicker than ~8 units). `to_sim_def()` converts it to the Dictionary `LevelSim` takes. The game starts at level 1 and follows `Levels.PATHS` (`levels/levels.gd`): "Siguiente" loads the next level (after the last level in `Levels.PATHS` it shows "¡Has terminado!" and goes back to 1), "Reintentar" reloads the current one; the HUD shows `Nivel N · title`. Override the start with `-- --level res://levels/x.tres` (a path outside the list works; "Siguiente" then goes to level 1).

Add a level: add an entry to `levels/level_specs.py`, run `python3 levels/gen_levels.py N` to write `levels/level_NN.tres`, add the path to `Levels.PATHS` (`levels/levels.gd`) and validate it (below). Don't hand-edit the `.tres`. Keep it inside the safe area so nothing is cut: field within x 60..660, y 110..1090 (sim coordinates; drawn 100 px lower, see Visual kit); pen positions and dog gates on the field edge; sheep inside the field. Colours: `coral`, `sky`, `lime`. One pen per colour. Dogs are authored as lanes (`lanes` in `level_specs.py`: one string per lane, front dog first, e.g. `"CS"`), with exactly one dog per sheep per colour; each lane has one gate x, spread along y 1070. `test/levels/` checks that `level_01.tres` loads, fits the safe area and plays to rest, and that every level in the list loads, has exactly one dog per sheep per colour, pen capacity = sheep and sane hedges (no validator run in the suite: too slow).

### Level list and design rules

Levels are authored in `levels/level_specs.py` and written with `python3 levels/gen_levels.py [N ...]` (pens/gates use fixed positions; one `.tres` per level). `gen_levels.py --out DIR` writes to another directory; a test checks the committed `.tres` equal the generator output (skipped if `python3` is missing). Validate every level after editing (below); `tools/validate_all.sh` (opt-in, ~3.5 min, not in `tools/test.sh`) runs `validate.gd --seeds 1` on every level in `Levels.PATHS` and fails if any is unsolvable.

| N | Title | Dogs | Lanes | Colours | Hedges | Winning orders (seed 1) |
|---|-------|------|-------|---------|--------|------|
| 1 | Primer perro | 4 | 2 | 2 | 0 | 6/6 (100%) |
| 2 | Dos de un color | 5 | 3 | 2 | 1 | 18/21 (86%) |
| 3 | Un seto | 6 | 3 | 3 | 1 | 46/57 (81%) |
| 4 | Tras la valla | 6 | 3 | 3 | 1 | 42/53 (79%) |
| 5 | Cada perro a lo suyo | 6 | 3 | 3 | 1 | 40/55 (73%) |
| 6 | Un pasillo | 7 | 3 | 3 | 2 | 54/77 (70%) |
| 7 | Pasto escondido | 7 | 3 | 3 | 1 | 52/93 (56%) |
| 8 | Rodear el seto | 8 | 3 | 3 | 1 | 115/229 (50%) |
| 9 | Dos setos | 8 | 4 | 3 | 2 | 100/200 (50%) |
| 10 | El laberinto | 8 | 4 | 3 | 2 | 98/921 (11%) |
| 11 | El primer salto | 7 | 3 | 3 | 2 | 0/0 (0%, requiere salto) |
| 12 | El seto cruzado | 8 | 4 | 3 | 3 | 8/8 (100%) |
| 13 | Ni saltando | 8 | 4 | 3 | 3 | 0/0 (0%, requiere salto) |
| 14 | La puerta cerrada | 7 | 3 | 3 | 0 | 69/69 (100%) |
| 15 | Puerta tras puerta | 7 | 3 | 3 | 1 | 29/29 (100%) |
| 16 | Puerta y salto | 7 | 4 | 3 | 1 | 0/0 (0%, requiere salto y puertas) |
| 17 | El lodazal | 6 | 4 | 3 | 1 | 180/180 (100%) |
| 18 | Barro y seto | 7 | 4 | 3 | 1 | 420/420 (100%) |
| 19 | Lodo y puerta | 6 | 4 | 3 | 1 | 78/78 (100%) |
| 20 | La piedra | 4 | 2 | 2 | 1 | 0/2 (0%, requiere piedra) |
| 21 | Piedra entre setos | 6 | 3 | 3 | 1 | 9/9 (100%) |
| 22 | La piedra maestra | 4 | 2 | 2 | 1 | 0/2 (0%, requiere piedra) |

- A dog that sees no sheep of its colour from its gate cannot go out: it is shown dimmed and, when tapped, shakes and nothing changes (`act` returns reason `no_target`); a queued dog is checked again when its turn comes and, if it sees none, is skipped (`dog_skipped`) and stays unused. A dog is never spent without a target. If nothing is out or queued and no front dog sees a sheep of its colour while sheep remain, the level is lost ("Ningún perro puede ver las ovejas que quedan"). Move other dogs first to reorganise the field.
- Tight counts: per colour, dogs == sheep == pen capacity (no spare dogs; a missed sheep loses that colour).
- Order matters through the lane queues (which colours sit behind which) and, with hedges hiding sheep from a gate, through which sheep each dog can reach; the ratio column is won/valid orders (only actions that a dog with a visible sheep can take are explored; L1 is trivial by design).
- At most 8 dogs/sheep per level (validator limit `MAX_DOGS`; lanes cut the number of orders); hedges inside the field, away from gates and pens, thicker than ~8 units.
- Targets: win ratio roughly decreases with the level (L1 100%, L2-9 50-86%, L10 11%) and every level keeps at least one winning order; every level solvable with seed 1 and sensitive orders <= 10% with `--seeds 3`. Milestones 11-22 restart easy by design (each introduces one mechanic: jump, gates, mud, power-ups) and decrease within the milestone; 20 and 22 are charge-required (plain orders block, a stone throw plus plain play wins).

### Mechanics beyond hedges (levels 11-22)

Four optional mechanics, one per 3-level milestone, all defined as plain data on `LevelDef` so every level stays hand-authorable and validator-checkable:

- **Jump (11-13, `jumps: int` charges)**: a power-up like stone and whistle, not a level rule. Arming it (bench button with charge pips) lets the **next released dog** leap over the single hedge blocking its sight (`LevelSim.jumpable_hedges`; two intersecting blockers still block). While armed the field's visibility follows the leap (sight rings and the shown shadow exempt the jumpable hedge), and a blocked loss is not declared while a charge remains, because the leap can still reach the sheep. The dog walks the hedge instead of around it and the render plays a mid-hop scale bump; leapable hedges wear a hop-arc mark and jump levels carry a ground legend.
- **Opening gates (14-16, `gates: [{rect, on}]`)**: door segments that start closed and block sight, targeting and dog movement exactly like hedges; they open on `release:<colour>` (a dog of that colour released) or `ticks:<n>`, once each. Opened gates cast no shadow. A closed gate is never jumpable: it must open first for a lone hedge behind it to become leappable.
- **Mud (17-19, `mud: [Rect2]`)**: pools that halve the velocity of every sheep whose centre is inside, per step (`Flock.mud_slow`). Mud is never solid and never blocks sight or movement; driven or scared sheep settle in or near the pool instead of scattering past it.
- **Power-ups (20-22, `stones: int`, `whistles: int`)**: per-level charges. A stone makes its tapped point a threat the sheep flee for 30 ticks (`LevelSim.throw_stone`); the whistle recalls the dog out to the end of its lane (`LevelSim.whistle`). The bench draws both buttons with charge pips; a refused use shakes the button and vibrates.

Levels 20 and 22 are charge-required (plain orders block; a sideways stone throw plus plain play wins); 21 validates plain with the stones as the human rescue tool. Levels 11 and 13 are charge-required the same way with the jump (an armed-leap search wins 11 with one charge to spare and 13 spending all three); 12 validates plain.

## Validator (`sim/level_validator.gd`, `tools/validate.gd`)

```bash
godot --headless -s tools/validate.gd -- levels/level_01.tres [--seeds N] [--list]
```

To validate a level run it with `--seeds 3` (8 dogs take well under a minute with lanes) and check `solvable: true`, the win ratio and `sensitive orders` <= 10%.

Plays every release order of the level's dogs (an order = a permutation of bench indices; each dog goes out after the previous one left, like the queue) and prints dogs, orders, orders won, win ratio, solvable, an example winning order, wins per first dog and elapsed time. `--seeds N` re-runs all orders with the level seed replaced by seed+k and reports how many orders change outcome across seeds (`sensitive orders`: wins depend on flock noise, not only on the order). `--list` prints every order with WIN/LOSE and sheep penned. Exit code: 0 solvable, 1 not solvable, 2 bad input. Up to 8 dogs.

API: `LevelValidator.new().validate(level_def_or_sim_dict, {seeds = 1}) -> Dictionary` (`dogs`, `orders_total`, `orders_won`, `win_ratio`, `solvable`, `example_order`, `wins_by_first_dog`, `outings`, `orders`, `elapsed_ms`; with seeds > 1 also `sensitive_orders`, `sensitive_ratio`, `won_by_seed`). It walks the permutation tree depth-first on one `LevelSim`, restoring the parent state with `LevelSim.duplicate_state()` / `restore(state)` after each outing, and stops a branch once the level is won or lost.

Visual check: `godot --path . --write-movie /tmp/x/f.png --fixed-fps 60 --quit-after 1100 -- --demo` (the demo releases the front dogs; the end overlay shows near frame 1000).

# Rebaño

A mobile puzzle game built with Godot 4 (GDScript), portrait 720x1280. Tap a sheepdog: it herds the sheep of its colour that it can see into its pen (nearest first, up to its capacity) and leaves. Every other sheep flees from it and the field rearranges. You win when the field is empty; you lose when no dogs are left and sheep remain. Long-press a dog to preview its sight area and which sheep it would take.

The previous Pixi version is archived at tag `pixi-final`.

## Architecture rule

**the simulation never draws and the renderer never decides.** The simulation (`sim/`) is plain GDScript (`RefCounted`, no scene nodes), fixed-timestep, seeded RNG, fully deterministic (no Godot physics engine). Scenes only read its state and draw it.

## Open and run

- Requires Godot 4.8 (`godot` on PATH).
- Editor: `godot -e --path .` (or open `project.godot` in Godot).
- Run: `godot --path .`

## Tests (headless)

```
tools/test.sh                               # whole suite (res://test)
tools/test.sh -a res://test/smoke_test.gd   # a single file
```

Wraps the gdUnit4 command-line runner and exits non-zero on failure. Reports go to `reports/` (git-ignored).

Clean clone: gdUnit4's runner needs Godot's script class cache, which lives in the git-ignored `.godot/`. If `.godot/global_script_class_cache.cfg` is missing, `tools/test.sh` first runs `godot --headless --editor --quit` to build it, then runs the tests and returns their exit code.

Vendored gdUnit4: **v6.2.3** (`addons/gdUnit4`), from https://github.com/godot-gdunit-labs/gdUnit4/releases/tag/v6.2.3.

## Layout

- `sim/` — pure simulation (no drawing)
- `scenes/` — scenes and rendering (`main.tscn`)
- `levels/` — handmade levels
- `tools/` — utilities (`test.sh`)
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

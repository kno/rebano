# Rebaño (working title)

Replace the Pixi.js "Prism Shift" rotation with one mobile game in Godot 4:
tap a sheepdog, it herds the sheep of its colour into its pen, every other
sheep flees and the field rearranges. Pixi version archived at tag `pixi-final`.

## Specs

S1 — User, verbatim: "este directorio implementa un proyecto con juegos, pero
los juegos son malísimos. dame una propuesta radical de cambio, probablemente
incluyendo cambio de motor de juego."

S2 — User, verbatim: "se juega sobre todo en movil." and "me gustan
especialmente donde tienes que elegir entidades para eliminar otras entidades de
la pantalla, como el de las hormigas que se llevan granos de arena". Choice:
"vamos con el 2, dame un plan" (option 2 = Rebaño: sheepdogs and sheep).

S3 — Engine and repo: Godot 4 with GDScript, project in this repo on branch
`feat/rebano`, replacing the Pixi/Vite/TypeScript project (user choice: "Mismo
repo, rama nueva (recomendado)"). Portrait logical resolution 720x1280,
touch-first.

S4 — Core rules (accepted plan):
- Sheep: has a colour, flocks with the others, flees from any dog nearby.
- Dog: waits in the bench at the bottom; has a colour, a capacity (how many
  sheep it can drive per outing) and an entry gate on the field edge.
- Pen: one per colour on the field edge, with a capacity.
- Turn: tap a dog; it herds to its pen the sheep of its colour it can see,
  nearest first, up to its capacity, then leaves. Other sheep flee from it.
- One dog on the field at a time, with a queue (user choice: "Uno a la vez +
  cola (recomendado)"): tapping a dog while another is out queues it; it is
  released automatically, in tap order, as soon as the previous dog leaves.
- Hedges (user choice "Setos que tapan la vista (recomendado)"): a dog takes
  only the sheep of its colour it can see from its gate at release time;
  hedges block that sight and are solid for sheep and dogs.
- Tight capacities (user choice "Perros y rediles justos"): levels are
  designed with no spare capacity — per colour, total dog capacity equals its
  sheep, and some pens hold less than a dog can drive.
- S9 — User, verbatim: "creo que antes del export, deberíamos trabajar las
  pantallas de inicio y algo del apartado gráfico, dame un pequeño plan".
  Plan accepted: T9 start/levels/pause screens + saved progress; T10 SVG
  sprites, scenery, juice, one type palette. Design directions live in
  design/rebano-pantallas/.
- Pace: the user said "las animaciones son muy lentas"; a typical dog outing
  must take about 3-4 s of real time (was up to ~40 s).
- Win: the field is empty. Lose: no dogs left and sheep remain.
- Long-press on a dog previews its sight area and which sheep it would take.

S5 — Repo rule kept, verbatim from the old README: "the simulation never draws
and the renderer never decides." The sim is plain GDScript (RefCounted, no
scene nodes), fixed timestep, seeded RNG, fully deterministic (no Godot physics
engine), and tested headless with gdUnit4 (`godot --headless`).

S6 — Validator replaces the generator: a headless tool simulates every dog
order of a level (≤6 dogs = 720 orders), reports whether it is solvable and how
many orders win; levels are handmade, never generated.

S7 — Prototype scope (phase 1): greybox only (circles, squares, lines), 10
handmade levels with only sheep, dogs and pens, playable on a phone. No art,
no new elements (hedges, rams, lambs, river, wolf) before the playtest gate.

S8 — Playtest gate (human): with 3-5 people on a phone, continue only if
levels 1-3 are understood without text, ≥3 people ask for "one more", and
losses feel fair.

S10 — Level variety (approved plan): redesign levels 4-10 so no two share the
same gimmick; each level introduces one new idea. Keep per-colour dog capacity
equal to that colour's sheep count; every level solvable with win ratio in band
(L4-5 20-60%, L6-10 5-30%); vary field size and pen placement. Gimmicks:
L4 narrow S-corridor, L5 pens far from the flock, L6 capacity split (one colour
in two outings) + hedge, L7 intermixed flock, L8 pen gate behind a hedge, L9
small dense field with six dogs, L10 finale combining corridor + far pen + split.

## Tasks

- T1 — S3,S5 — Godot project scaffold: remove the Pixi/Vite project, add
  project.godot (portrait 720x1280, mobile renderer), folder layout (sim/,
  scenes/, levels/, tools/, test/), vendored gdUnit4, headless test command,
  .gitignore, README. commit: 9cc7e38 (remove web), c95ffa3 (vendor gdUnit4),
  694a00c (scaffold)
- T2 — S4,S5 — flock sim: sheep flocking, flee from dogs, fixed step, seeded
  RNG, determinism tests. commit: 6d583b7 (10 tests green; perf 200 sheep x
  600 steps ~1.1 s headless desktop; native review not due: medium, under
  budget)
- T3 — S4,S5 — dog herding, pens, capacity, line of sight, level sim (act →
  events; playing/won/lost) + tests. commit: c39bfe9 (24 tests green; native
  review not due: medium, under budget)
- T3b — S4 — faster pace (outing ~3-4 s) + dog queue in LevelSim + sandbox
  shows queued dogs. commit: bfbd2ed (32 tests green; avg outing 171 ticks =
  2.8 s, worst 5.2 s; 8 flock sub-steps per tick; sandbox orders: 1 of 4 won,
  the capacity-6 dog often pens only 5; native review not due)
- T9 — S9 — screens: start, level select (completed/available/locked),
  saved progress in user://, back buttons on game and end overlays.
  Handoff of design/rebano-pantallas/01-granja-ilustrada.html (implemented
  inline after the worker wrote nothing). commit: 235dfc3 (72 tests green;
  start + level-select captured and matched against the artboard)
- T10 — S9 — art pass: scenery (tufts + flowers), juice (pen puffs, dog
  gait, logo bob), single palette. commit: baaa638 (72 tests green). Deferred
  with reason: SVG→texture sprite conversion (code-drawn sprites are already
  cohesive and match artboard 01) and a bundled rounded typeface (needs a font
  asset decision).
- T6c — S4 — early loss when a colour has no dog left (Log L13).
  commit: 4289535
- T4b — S4 — hedges: LevelDef data, sight from the gate, solid for sheep
  and dogs, drawn on the field, preview honours them. commit: 2dde3e2 (52 tests
  green; the old level_01 still 112/120 at that commit (level_01 was rewritten
  in T6); level_hedge_demo is 0/120 — unsolvable,
  demo only, to be replaced in T6)
- T4c — S4 — bug L12: the dog gets stuck against a hedge; reproduce
  headlessly across all levels/orders, fix steering, re-validate. commit:
  8c1b2b0 (stuck episodes 708 -> 0; 65 tests green; re-validation pushed L4,
  L5, L6, L9 over 10% sensitive and L7 to 4.9% win -> retune T6b).
- T6b — S4,S6 — retune levels that left their targets after T4c.
  commit: 5a28015 (all 10 in target; win %: L1 100, L2 100, L3 53.3, L4 58.3,
  L5 53.3, L6 25.8, L7 5.8, L8 7.1, L9 11.5, L10 5.6; L3-L5 curve is flat)
- T4 — S6 — headless validator over all dog orders + tests. commit: 3208fb6
  (46 tests green; level_01: 112/120 orders win (93.3%), seeds 1-5 win
  112..120, 13 orders (10.8%) flip with flock noise; ~14 s per seed)
- T5 — S4,S7 — greybox field scene, dog bench tap, long-press preview.
  commit: 1939125 (game scene from LevelDef, level_01.tres; 38 tests green;
  main.tscn instances game.tscn; native review not due). test.sh follow-up:
  1dd67a1
- T6 — S7 — 10 handmade levels validated by T4 + minimal level select.
  commit: 1b08ba1 (56 tests green; all 10 solvable, sensitive orders <=10%;
  win %: 100,100,45.8,20.8,18.3,7.5,5.0,7.4,10.0,5.6. Deviations: hedges from
  L3 because tight capacities without hedges = 100% wins; L5 at 18.3% below
  its 20-60% target; "pen smaller than its dog" rule is impossible with tight
  capacities. L3-L6 and L7-L10 share sheep layouts — variety is thin)
- T7 — S2,S7 — mobile export presets (Android/iOS) and a device build.
  commit: —
- T8 — S8 — playtest gate (human). Phase 2+ is planned only after it passes.

- T13 — S10 — redesign levels 4-10 per the approved table (one gimmick each);
  keep L1-3 as tutorial; re-run validate_all and tune positions (never weaken
  the rules); capture a few levels to confirm they look distinct; commit per
  level. worker edits levels/*.tres, parent validates and commits.

## Log

L1 (user): "este directorio implementa un proyecto con juegos, pero los juegos
son malísimos. dame una propuesta radical de cambio, probablemente incluyendo
cambio de motor de juego."

L2 (user): "se juega sobre todo en movil. me gusta más otra mecánicas,
propónme cosas. me gustan especialmente donde tienes que elegir entidades para
eliminar otras entidades de la pantalla, como el de las hormigas que se llevan
granos de arena, pero propónme 5 opciones"

L3 (user): "vamos con el 2, dame un plan"

L4 (decisions): repo = same repo, new branch `feat/rebano`; uncommitted
generator changes = discarded; Pixi version tagged `pixi-final` at a2af958.

L5 (decision): install Godot 4 via Homebrew (`brew install --cask godot`),
GDScript variant.

L7 (user): "me gustaría ver algo antes de seguir" — a throwaway greybox
sandbox (scenes/sandbox/) shows the flock and the dog/pen loop before T4.

L8 (user, after playing the sandbox 9249c04): "no se cual es el objetivo del
juego, no veo al perro y las imágenes que representan las ovejas son
círculos..." — sandbox gets a goal banner, visible dog sprites (bench +
field), sheep-shaped sheep and fenced pens, verified via --write-movie frames.

L9 (user): "cual es la dificultad del juego?" — answered: almost none by
design yet (all sheep visible, order barely matters); user: "vale,
trataremos la dificultad más adelante, de momento, veo que las animaciones
son muy lentas. Además, tengo la duda de si debemos permitir o no lanzar más
de un perro a la vez". Decision: "Uno a la vez + cola (recomendado)".

L10 (user): "vamos con t4" — resume difficulty work with the validator.

L11 (evidence + decision): validator on level_01 = 93.3% of orders win,
10.8% flip with flock noise → the level is trivial. Asked what to add; user
selected "Setos que tapan la vista (recomendado)" and "Perros y rediles
justos" (not "Menos azar al encerrar").

L12 (user bug): "a veces el perro se queda bloqueado contra el seto".

L14 (plan + decision): user: "arranga gentle design para hacerlas propuestas
gráficas" — design/rebano-pantallas/ with three directions for the start
screen and the game look; T7 export comes after T9/T10.
Canvas: http://127.0.0.1:53222/…/d/rebano-pantallas/ (01 granja ilustrada,
02 flat minimal, 03 pixel arcade). User comments on 01 applied and resolved
(real sheep/dog sprites, centred names, unified states, back arrow top-left,
wandering + animated sheep and trotting dog). L15: user chose 01 via the
canvas implement handoff; worker implements T9.

L13 (user rule): "la partida debe darse por perdida antes de tiempo: si
quedan ovejas de un color fuera del redil y no quedan perros de ese color,
se ha perdido la partida" — early loss per colour (commit 4289535); 66 tests
green; all 10 levels still solvable with the same win ratios.

L16 (implementation): T9 screens implemented inline (worker wrote nothing).
scenes/screens: start_screen, level_select, root router; levels/progress.gd
(pure logic + tolerant user:// save, 6 tests); SheepArt extracted and shared
(with optional scale); game emits won/back_pressed + start_at; hud back
button; main.tscn instances root.tscn. commit 235dfc3; 72 tests green; start
and level-select captured via --write-movie and matched against artboard 01.

L17 (user): "T10" — do the art pass. Implemented inline: scenery (tufts +
flowers, seeded) on field + start prado, juice (wool puffs on penned, dog leg
gait, logo bob), shared palette constants (commit baaa638; 72 tests green).
Deferred with reason: SVG→texture sprites (current code-drawn sprites already
match artboard 01) and bundled rounded typeface (needs a font asset).

L18 (user feedback): "el fondo siempre igual no me gusta" — per-level
background: Palette.GROUNDS (4 subtle tones) cycled by level index +
per-level scenery seed (commit 66e3225); level 1 vs level 4 captured and
visibly different.

L19 (user): chose Android after "sigue" — T7 export. Installed the 4.8 export
templates; pointed android sdk/keystore/JDK at real paths (gradle 8.14 rejects
Java 27, so a Temurin 17 tarball under ~/jdk17). The gradle build failed at
packaging (libs/debug), so the preset uses the non-gradle prebuilt
android_debug.apk template. Signed debug APK at build/rebano-debug.apk
(56.5 MB), export exit 0 (commits a0f8acf, 237a537). T8 playtest pending: no
adb device connected.

L20 (user, after playtesting the APK): "ya lo he instalado y hay varios
problemas, algunos de diseño, que no se ajusta correctamente a la pantalla,
otros de jugabilidad, no se ha terminado la partida a pesar de que los perros
de un color con ovejas pendientes se habían acabado, porque el otros perros
estaban en la cola, y otros de dificultad, los niveles se medio repiten. Dame
un plan para atajar todos estos problemas de forma ordenada."

L21 (implementation, T13): worker hit a 429 rate limit, so levels 4-10 were
redesigned inline per S10. All 10 solvable. Win %: L1 100, L2 100, L3 53.3,
L4 100, L5 100, L6 100, L7 3.3, L8 4.4, L9 100, L10 4.0. Deviations from the
planned bands are large (L4-L6/L9 too easy at 100%, L7/L8/L10 too hard at ~4%);
a difficulty tuning pass is the natural follow-up. commit 9311341.

L22 (user bug + fix): level 7's cap-1 red dog was blind (its gate's line of
sight to the flock crossed the hedge), so releasing it wasted the dog. Removed
the hedge (d2aaacc). validate_all all solvable; win %: 100,100,53,100,100,100,
100,4.4,100,4.0. L8 and L10 remain the hard outliers; tuning awaits playtest
feedback.

L23 (user): 7/8 identical, 9 trivial, 10 copies 8. Redesigned: L7 vertical
columns (42.4%), L8 horizontal rows (82.5%), L9 three intermixed columns
(17.8%), L10 far-pen vertical-split finale (22.8%). All solvable, each with a
distinct geometry. commits a28e088, 63cce9c, 7615a6e.

L6 (evidence, T1): Godot 4.8 + gdUnit4 v6.2.3 (byte-identical to the official
tag). Independent verify found README not verbatim and test.sh failing on a
clean clone; both fixed. Native review of the full commit hit
lens_context_budget_exceeded; user chose to split it into 3 commits and review
only the scaffold: approved (lineage review-10e9b9ce52abfc07). Advisory
follow-ups: tools/test.sh swallows class-cache bootstrap failures and exports an
empty GODOT_BIN when godot is missing (R2-001, R3-001); smoke test does not
check stretch/orientation/touch settings (R3-002).

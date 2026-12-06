# Lumen mechanics rotation (provisional title)

Replace the three current mechanics (blast, tube-sort, ants) with four new
proven-fun mechanics under the Lumen light fantasy. Each mechanic keeps the
repo's core rule: the simulation never draws and the renderer never decides.

## Specs

S1 — User, verbatim: "busca nuevas mecánicas porque esas mecánicas no
funcionan". Clarified by the user: the mechanics "Responden pero no divierten"
and the failure covers "Las tres mecánicas".

S2 — User decision (multi-select, all four selected): replace the current set
with "Ruteo de láseres (Recomendado)", "Mezcla de colores (Recomendado)",
"Cascada de fusión (Recomendado)" and "Slide-arrow".

S3 — Repo rule, verbatim from README: "the simulation never draws and the
renderer never decides." Every new mechanic is plain TypeScript with no DOM,
tested headless with vitest, and its view only draws state and asks via
`host.play(move)`.

## Tasks

- T1 — S1,S2,S3 — mechanic `beam` (laser routing): sim + headless tests +
  view. commit: 2a1fee5
- T2 — S1,S2,S3 — mechanic `spectrum` (colour mixing): sim + headless tests +
  view. commit: dddc0f0
- T3 — S1,S2,S3 — mechanic `cascade` (merge drops): sim + headless tests +
  view. commit: 532b05d
- T4 — S1,S2,S3 — mechanic `slide` (arrow slides): sim + headless tests +
  view. commit: a3e3dc9
- T5 — S1,S2 — wiring: LEVELS rotation over the four, mountSpec cases,
  TINTS, remove blast/tube-sort/ants (code + tests), README. commit: e739bd8

## Log

L1 (user): "busca nuevas mecánicas porque esas mecánicas no funcionan"

L2 (clarification): failure = "Responden pero no divierte"; scope = "Las tres
mecánicas". Research concluded the current set lacks player agency; the four
selected candidates are proven archetypes (Lazors-style routing, PRISM-style
colour mixing, Suika-style cascade, Arrow Puzzle-style slides).

L3 (agent design decisions): folder names and contracts —
`beam` (rotate mirrors/prisms so every target is lit; no lose state),
`spectrum` (route primary beams, targets demand exact mixed colours; no lose
state), `cascade` (drop prisms, equal wavelengths fuse and cascade; win = top
wavelength, lose = board full), `slide` (pieces slide on their axis until
obstacle; reach an edge and they exit; win = board empty, lose = every piece
frozen). Titles: Refraction, Spectrum Mix, Fusion Cascade, Prism Slide.

L4 (agent, close): all five tasks executed and verified — typecheck clean,
77/77 tests (four mechanic suites + progression + level solvability), build
OK. Manual playthrough of the four new boards still pending `npm run dev`.
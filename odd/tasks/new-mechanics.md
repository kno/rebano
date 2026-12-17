# New mechanics and levels 11-22

Four mechanics (jump hedge, opening gate, mud, stone/whistle power-ups), no new animals, one per
3-level milestone, difficulty curve and stars renormalised with the new levels. Branch `feat/new-mechanics`.

## Specs

- S1: «Saltar seto (recomendada), Puerta que se abre, Barro, Power-ups: piedra y silbato» — the four adopted mechanics.
- S2: «Ninguno» — no new animals (no goat, wolf or black sheep).
- S3: «Una por hito de 3 niveles (recomendada)» — milestones: 11-13 jump hedge, 14-16 opening gate, 17-19 mud, 20-22 power-ups.
- S4: «Sí, junto con los nuevos (recomendada)» — renormalise the difficulty curve and star thresholds together with levels 11-22 (fixes the non-monotonic curve where level 4 is easier than 2 and 3).
- S5: original request: «vamos a retomar los nuevos niveles y mecánicas. retomamos la discusión. las mecánicas pueden ser nuevos elementos en el campo de juego o power ups, como saltar seto».

## Tasks

- T1 (S1 jump, S5): jump-hedge mechanic — `LevelDef.jump` flag; release and `no_target` exempt at most one intersecting hedge (`LevelSim.jumpable_hedges`); shown-dog shadow ignores jumpable hedges; release hop arc render; pure-geometry tests. Inline. Commit: 9e259c4 (169 cases green).
- T2 (S1, S3): levels 11-13 with jump, generated in `levels/level_specs.py`, validated solvable. Inline. Commit: bab7f9f (195 cases green; wired: PATHS 13, count test, grid parameterised by level count).
- T3 (S1 gate): opening-gate mechanic — `LevelDef.gates` entries `{rect, on}` opened by a colour's dog release or a tick count; active-hedge list replaces static hedges for sight, `no_target` and shadow; wooden door render swinging open. Inline. Commit: 570dc21 (179 cases green; opened gates draw nothing, no swing animation yet).
- T4 (S1, S3): levels 14-16 with gates. Inline. Commit: 39affcd (196 cases green; never-open triangulation proves each gate bites; 100% of orders on 14-16).
- T5 (S1 mud): mud mechanic — `LevelDef.mud` rects; sheep centre inside mud halves velocity per step (`Flock.mud_slow`); deterministic settle tests; brown patch render. Inline. Commit: f3355ad (187 cases green). Note: the handoff's "ends further" wording was physically unsatisfiable with a slow mechanic; the test pins the true consequence (muddy sheep ends closer, entered the mud, not pushed out).
- T6 (S1, S3): levels 17-19 with mud. Inline. Commit: 850cbed (197 cases green; pool-empty triangulation 17 96.5%, 18 98.8%, 19 61.3%). Note: 17-19 share one rescue layout (milestone mechanic, different dressing); distinct layouts deferred unless the user asks.
- T7 (S1 power-ups): stone (tap button, tap field: impact point joins threats for 30 ticks) and whistle (recall the dog out to its lane end); per-level charges in `LevelDef`; bench-side buttons with charge pips; events and tests. Inline. Commit: becceb1 (195 cases green).
- T8 (S1, S3): levels 20-22 with power-ups. Inline (worker died mid-task twice; finished by parent). Commit: dddd363 (197 cases green; 20/22 charge-required proven with a headless stone-throw + plain play; 21 plain 100% with stones as rescue; 21 first draft fixed: five dogs for six sheep).
- T9 (S4): regenerate/renormalise the curve of levels 1-22 and recompute star thresholds with `tools/calibrate_stars.gd`; update README and this document. Inline. Commit: 20bb5cc (197 cases green).

- T10 (S1, user correction): jump reworked from automatic level rule into a charge power-up (arm button, next dog leaps, visibility follows, blocked-loss suppressed while charges remain); levels 11-13 carry `jumps` charges; 11 and 13 certified by an armed-leap search, 12 plain. Commit: (this slice).

## Log

- L1: «vamos a retomar los nuevos niveles y mecánicas. retomamos la discusión. las mecánicas pueden ser nuevos elementos en el campo de juego o power ups, como saltar seto»
- L2: decisions — mechanics: «Saltar seto (recomendada), Puerta que se abre, Barro, Power-ups: piedra y silbato»; animals: «Ninguno»; pacing: «Una por hito de 3 niveles (recomendada)»; curve: «Sí, junto con los nuevos (recomendada)».
- L4: T1 done inline (worker failed with no output and left no changes; suite 169 green, commit 9e259c4). Hop and shadow exemption are render-only and will be confirmed visually when level 11 (T2) is playable.
- L5: T3 done by worker and reviewed inline: gates are not jumpable (`jumpable_hedges` rejects indices past the hedges), shadow cache keyed on the blocker set, gate state in duplicate/restore/snapshot; suite 179 green, commit 570dc21. Gates block sheep movement is out of scope per task routing (flagged by writer; revisit in T4 if levels need it).
- L6: T5 done by worker, reviewed and committed (f3355ad, 187 green). Mud is not solid and does not block sight (triangulated against hedges).
- L7: T7 done by worker, reviewed and committed (becceb1, 195 green): input guarded by visible/menu_open/field rect; `_recall` replaces dog_left with dog_recalled and shares `_after_outing` with `_finish_outing`; lanes ride duplicate/restore/snapshot because whistle mutates them.
- L8: T2 wiring done (option A + gen_levels emits jump): levels 11-13 regenerated losslessly with the flag, wired into PATHS (13), count test and level-select grid updated; validated 100/86/82% of orders; committed bab7f9f. Difficulty note: 11-13 are easier than 10 (jump opens sight); T9 renormalises.
- L9: T4 done by worker on retry (first run died silent with an empty tree): gates emitted by the generator (7th spec element), levels 14-16 wired (PATHS 16), +1 structural gate test; committed 39affcd. Level 15's order tree is small (29 orders) by design (linear chain with one forced opener).
- L10: T6 done by worker, reviewed and committed (850cbed, 197 green). Worker left an inert backup of level_specs.py in /tmp (outside its surface, reported); removed by parent as session-created temp.
- L11: T8 finished inline after two silent worker deaths (the second left partial work: level 20 designed and generated, generator support for stones/whistles). Parent fixed level 21's dog count, validated 20/21/22 (0/100/0 plain), proved the charge-required cases with /tmp/proof_pu.gd (sideways stone throw then plain play wins), wired PATHS to 22; committed dddd363.
- L12: T9 done inline: level 4 retuned to 79% (42/53, 3.8% sensitive at seed 3) so 1-10 decreases monotonically; win rates and fastest times for 11-22 measured (job-7) and tabulated in README; star formula verified for all 22 (minima 1.2-5.9 s; charge-required 20/22 win in ~2.2 s post-throw); README mechanics subsection added. Committed 20bb5cc. Roadmap T1-T9 complete on feat/new-mechanics.
- L13: user correction: «No el power up de salto no debe de funcionar así. Lo que tiene que ser es que cuando el jugador lo decida, el siguiente perro que pulses tiene la capacidad de pasar por encima de un setup. Esto también hay que tenerlo en cuenta a la hora de finalizar la partida. Si tienes un power up de salto, no debe de finalizar. Si el perro puede saltar y ver las ojas de detrás. También hay que tenerlo en cuenta que si tienes el power a la activado, cambia la visibilidad.» Implemented: `LevelDef.jumps` charges, bench jump button with pips and armed accent, `LevelSim` arm/consume/visibility/blocked-loss rules, leap marks and legend kept; jump_test and gate_test re-written to the power-up semantics; proof_jump2.gd (memoised DFS over duplicate/restore) certifies 11 (won, 1 charge spare) and 13 (won, 3 charges spent); 12 plain 100%.
- L3: agent-set design defaults (user may veto): jump exempts at most one hedge intersecting the gate-sheep segment and only in jump levels; gate opens on the release of a dog of the linked colour or at a tick count; mud halves sheep velocity per step while their centre is inside; stone = impact point as threat for 30 ticks; whistle recalls the dog currently out to the end of its lane.
- L14: user correction: «las mecánicas de las puertas no se aprecia, no se ve la puerta abierta, no se sabe que va a cambiar de estado». Implemented: `LevelSim.gate_trigger`/`gate_countdown` expose the pending trigger; FieldView draws a pulsing badge on closed gates (team-colour dot for release gates, remaining-tick countdown for tick gates) and an opened-gate render (posts, faded dashed threshold, leaves folded open) instead of drawing nothing; verified with --write-movie frames on level 15 (closed badges, both opened states); +1 gate test (205 green).

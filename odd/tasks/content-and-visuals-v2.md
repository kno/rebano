# Levels and visuals v2 (provisional title)

Many more levels with verified solvability, and a large step up in visual
production value.

## Specs

S1 — User, verbatim: "los niveles son absurdamente simples, deben generarse
muchos más niveles."

S2 — User, verbatim: "el apartado gráfico tiene que cambiar mucho con
gráficos más profesionales."

## Tasks

- T1 — S1 — level generator: seeded, deterministic, solvability-verified
  generation for all four mechanics with a difficulty ramp. commit: dc340ac
- T2 — S1 — wire the generated pack into LEVELS behind the curated intro.
  commit: e09c811
- T3 — S2 — visual overhaul (direction: Mixto — procedural + hero assets).
  Image-generation models are unavailable in this environment, so the hero
  assets are hand-built SVG instead of AI-generated; reported to the user.
  Foundation commit: 7ac19b0. Work units: beam a93b392, spectrum 1645d2c,
  cascade 922e353, slide 44a0c3d, chrome 0aba982.
- T4 — S1 — difficulty and interest pass on the generated pack: tighter
  solutions (every piece necessary), decoys, steeper ramp, mixed-colour
  targets, deeper slide solutions. commit: 5948e87
- T5 — S1 — slide boards must interlock: user screenshot shows every piece
  exiting in one tap (no blocking, no ordering). Replace the vacuous BFS
  depth criterion with start-blocking and dependency-chain criteria.
  commit: 7c8b06d
- T6 — S1 — slide bounds and decision space: user screenshots show prisms
  drawn outside the board plate (declared height smaller than piece rows)
  and single-lane boards whose exit order is forced. Pieces must fit the
  declared board and boards need crossing lanes with real choices.
  commit: 5551b27
- T7 — S1 — user: "ahora añade animaciones a los cubos cuando se mueven o a
  los lasers cuando cambian de dirección". Slide prisms travel along their
  lane; cascade orbs drop with gravity; beam/spectrum paths reveal from the
  emitter on change and mirrors rotate physically. View-only, four writers.
  Commits: slide 6e54269, spectrum e09b156, cascade c8c4169, beam f46671e.

## Log

L1 (user): "los niveles son absurdamente simples, deben generarse muchos más
niveles. el apartado gráfico tiene que cambiar mucho con gráficos más
profesionales"
L2 (user, decision): graphic direction = "Mixto: procedural + assets hero".
L3 (user): "los niveles no tienen ninguna dificultad, haz que tengan algo de
interés" — the generated pack starts at curated difficulty and the boards
lack pressure; T4 adds verifiable interest criteria.
L4 (user, with screenshot of a 5-prism slide board): "este juego no tiene
ninguna dificultad, igual que el resto" — slide pieces are placed
independently and all exit in one tap; the T4 depth criterion was vacuous
(depth ≥ piece count structurally). T5: interlocked construction.
L5 (user, with two slide screenshots): "hay interlock, pero sigue siendo
trivial. además el fondo cuadriculado no está bien puesto" — single-lane
boards have a forced edge-first order, and prisms are drawn outside the
board plate because piece rows exceed the declared board height.
L6 (user): "los lasers no se animan, de hecho, no se mueven y te pasas el
nivel sin que el laser se haya puesto en su lugar" — the victory gate
froze the view clock at t=0, so winning-move reveals never completed;
fixed with a presentation-only tickView on finished levels.
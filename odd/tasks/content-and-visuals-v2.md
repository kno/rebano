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

## Log

L1 (user): "los niveles son absurdamente simples, deben generarse muchos más
niveles. el apartado gráfico tiene que cambiar mucho con gráficos más
profesionales"
L2 (user, decision): graphic direction = "Mixto: procedural + assets hero".
L3 (user): "los niveles no tienen ninguna dificultad, haz que tengan algo de
interés" — the generated pack starts at curated difficulty and the boards
lack pressure; T4 adds verifiable interest criteria.
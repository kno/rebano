# Lumen look and feel (provisional title)

Unify the three mechanics under one "light/optics" fantasy and bring the whole
game to a professional look and feel: design system, coherent UX across
mechanics, motion, platform packaging and audio. Presentation layer only: the
simulation rules in `src/mechanics/*/sim.ts` do not change.

## Specs

S1 — "haz un plan para que tengan un look and feel profesional": design system.
Shared type-scale tokens in `theme.ts` (no magic sizes 18-88px), shared motion
tokens (durations + easings) in a new `motion.ts`, a small dependency-free
tween helper on the Pixi ticker, all colours through `theme`/`tileColor` (no
hard-coded hex in `play.ts`, `menu.ts`, `overlay.ts`, `ants/view.ts`), and
`drawButton` gains pressed/disabled states used everywhere (overlay MENU button
included).

S2 — Direction chosen by the user: "1 — Lumen (óptica/prisma)" (Route A: one
product, three optical phenomena). Tile palette re-mapped as spectrum
wavelengths, glass-panel surfaces, spectral backdrop, ants reframed as light
motes building a crystal, copy justified by the name "Prism Shift".

S3 — "tengan sentido": coherence across mechanics. A shared `HintBar`
component used by all three views (blast currently has no in-game instruction);
uniform illegal-action feedback (shake + red flash on the touched element) in
all three; pressed/selected affordance on tappable pieces in all three views.

S4 — Per-mechanic win/lose wording: each mechanic exposes its own unit noun
(bubbles / layers / motes) and victory/defeat titles; the overlay stops
showing "tiles cleared" for every mechanic.

S5 — Motion: level transition fade/slide instead of instant destroy+mount;
menu and overlay enter with scale+alpha instead of visibility flip; progress
bar animates its fill and pops on completion; victory choreography (staggered
bursts) before the overlay; tube-sort selection lifts with easing.

S6 — Platform packaging: favicon + web manifest, splash/loading state instead
of a blank screen during bundle init, fatal-error banner using the game skin,
`?level=` deep-link available only in dev builds.

S7 — "No audio yet" known gap: WebAudio SFX (tap, invalid, complete, win) with
a mute toggle persisted in storage. No music.

## Tasks

- T1 — S1 — design system: `motion.ts` (tween + easing tokens), type scale in
  `theme.ts`, hex cleanup, button states. commit: 3166eff
- T2 — S2 — Lumen art direction: spectrum palette, glass skin, backdrop, ants
  light-mote lore. commit: e1b65d4
- T3 — S3,S4 — coherence: shared HintBar, uniform illegal feedback, pressed
  states, per-mechanic wording. commit: 1b3c4dc
- T4 — S5 — motion: transitions, animated HUD, victory choreography, tube
  lift. commit: 26d367e
- T5 — S6 — packaging: favicon/manifest, splash, error banner, dev-only
  `?level=`. commit: 1b2dabd
- T6 — S7 — audio: WebAudio SFX, mute toggle, persistence. commit: a22cea0

## Log

L1 (user): "los juegos en este repo parecen amateur, haz un plan para que
tengan un look and feel profesional y tengan sentido. Analiza en profundidaz"

L2 (agent plan, accepted): three art directions proposed (Lumen / Atelier /
Neon Arcade); phases: identity, design system, coherence, motion, platform,
audio.

L3 (user): "adelante con ello"

L4 (user decision): direction "1 — Lumen (óptica/prisma)" (Route A). Real name
to be decided after the direction is executed; "Prism Shift" kept meanwhile.

L5 (agent decision, T3): a pressed sink on valid taps is unobservable because
move resolution is synchronous (host.play redraws immediately); the
illegal-tap flash (shake + red burst) covers the missing affordance.

L6 (agent, close): all six tasks executed and verified (typecheck, 70/70
tests, build per task). Manual play-through of the new motion and audio is
still pending `npm run dev`, as with the previous feature.
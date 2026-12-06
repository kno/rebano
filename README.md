# Prism Shift

A colour-tile puzzle game where **the mechanic rotates between levels**, all
under one fantasy: you are light. Four proven puzzle archetypes share one
finger: *Refraction* routes a beam with mirrors, *Spectrum Mix* blends
wavelengths to feed every target its exact colour, *Fusion Cascade* drops and
fuses prisms in cascading chains, and *Prism Slide* sends prisms sliding until
something stops them. Same finger, different game.

Working title: "Prism Shift" is a placeholder.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # rules, without a browser
npm run typecheck
npm run build && npm run preview
```

`?level=3` jumps straight to a level in dev builds (`npm run dev`), which is
how each mechanic is checked in isolation; in production builds the flag is
ignored.

## How it is put together

```text
src/core/        the shared vocabulary: Colour, Mechanic, Move, GameEvent, RNG
  types.ts       the Mechanic<S> contract every mechanic implements
  session.ts     one playthrough = a mechanic plus the state it owns
src/mechanics/   one folder per mechanic: sim.ts (rules) + view.ts (pixels)
  beam/          "Refraction": mirrors and splitters route the light
  spectrum/      "Spectrum Mix": mix red/green/blue to feed each target
  cascade/       "Fusion Cascade": drop prisms, equal wavelengths fuse
  slide/         "Prism Slide": tap a prism, it slides until it stops
src/render/      PixiJS stage, logical layout, backdrop, skin, HUD, menu, overlay
src/game/        level rotation, progress, the loop that drives everything
test/            one suite per mechanic, plus the core contract
```

The one rule that keeps this from collapsing: **the simulation never draws and
the renderer never decides.**

- A mechanic owns its state, says which moves are legal, resolves them, and
  reports `playing | won | lost`.
- A view receives that state and those events. It draws and it asks
  (`host.play(move)`); it holds no rules.
- Because the rules are plain TypeScript with no DOM, every mechanic is tested
  headless with `vitest`.

This is also why the rotation is cheap: adding a mechanic means adding a folder,
a test file and a `case` in `src/game/play.ts`. The game loop does not change.

## Adding a mechanic

1. `src/mechanics/<name>/sim.ts` — implement `Mechanic<YourState>`: `create`,
   `snapshot`, `legalMoves`, `act`, optional `tick`, `status`, `progress`.
2. `test/mechanics/<name>.test.ts` — prove the rules, including what a rejected
   move leaves untouched.
3. `src/mechanics/<name>/view.ts` — draw the state and translate pointer input
   into moves.
4. Wire it: a `case` in `mountSpec` (`src/game/play.ts`) and entries in
   `LEVELS` (`src/game/levels.ts`).

## Design box

Everything is drawn in a logical 720x1280 portrait box and scaled to fit, so the
same layout works on a phone, a tablet and a desktop window. Layout is
recomputed every frame because mobile browsers resize the canvas when the URL bar
collapses.

## Going to a mobile app

The build is plain static web, so the port is a wrapper, not a rewrite:

```bash
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android
npx cap init "Prism Shift" com.example.prismshift --web-dir dist
npm run build && npx cap add ios && npx cap add android && npx cap sync
```

Two constraints are already honoured so this keeps working: input is
`pointerdown`/`pointermove` first (no hover, no keyboard as the main path), and
the renderer asks for WebGL rather than WebGPU, which embedded WebViews support
far more reliably.

Progress is stored in `localStorage`; swap `src/game/progress.ts` for a native
storage plugin when you wrap it.

## Known gaps

- No music yet; sound effects are synthesised in `src/game/audio.ts` and can
  be muted from the HUD (the choice persists).
- Level progression saves the unlocked index, but a finished level is not scored.
- Refraction and Spectrum Mix have no lose state by design: every board is
  solvable by rotating pieces, proven by brute force in
  `test/game/levels.test.ts`.

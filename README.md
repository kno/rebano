# Rebaño

A cozy portrait puzzle game built with Godot 4.8 in GDScript: herd every sheep into its pen
using sheepdogs that each take exactly one sheep, queued in lanes. Ships for Android and iOS
and runs in the browser.

<img src="screenshots/03-campo.png" width="320" alt="Game field"> <img src="screenshots/06-victoria.png" width="320" alt="Victory modal">

## How it plays

- One dog per sheep: a dog herds exactly one sheep of its colour — the nearest one it can see
  from its gate — then walks home.
- Dogs wait in lanes, in order; only the front dog of a lane can be tapped. Releasing it sends
  it out to herd and back.
- Hold a dog to see its visibility: the shaded zone is what its gate cannot see, and hedges
  block sight. A dog that sees nothing shakes instead of going out.
- Win by emptying the field; lose as soon as a colour has fewer dogs left than sheep on the
  field. Stars are earned by completion time.

## Run it

- Requires Godot 4.8 on PATH: `godot --path .`
- Headless test suite (gdUnit4): `bash tools/test.sh`

## Build

- **Android** (debug-signed APK):
  `ANDROID_HOME="$HOME/Library/Android/sdk" godot --headless --export-debug "Android" build/rebano-debug.apk`
- **iOS** (sideload): the `iOS` preset exports an Xcode project only; build it unsigned with
  `xcodebuild … CODE_SIGNING_ALLOWED=NO`, pack `Payload/Rebano.app` into an `.ipa` and install
  with AltStore or Sideloadly using your Apple ID (a free account re-signs every 7 days).
  Full recipe: git history or `export_presets.cfg` comments; the bundle is `com.rebano.game`.
- **Web**: live at <https://kno.github.io/rebano/>. The `Web` preset exports nothreads
  (no SharedArrayBuffer), so any static host works; the Pages branch `gh-pages` carries the
  export. Safari cannot decode Ogg Vorbis, so the web build loads MP3 renders of the same
  audio assets.

## Levels and mechanics

22 levels, one mechanic per 3-level milestone: sight lines and hedges (1-10), jump charges
(11-13), opening gates (14-16), mud (17-19), stone and whistle power-ups (20-22). Levels are
authored in `levels/level_specs.py` and written with `python3 levels/gen_levels.py N`; every
level is validated for solvability with
`godot --headless -s tools/validate.gd -- levels/level_NN.tres --seeds 3`. On levels with jump
charges the search also explores the armed branch (a blind front dog behind exactly one hedge from
a sheep of its colour can be released with the power-up armed), so 11, 13 and 16 report
`solvable: true`; the stone levels 20 and 22 stay plain-only by design (stone aim is continuous)
and are certified by armed-throw proofs instead.

## Architecture

- `sim/` — plain-data deterministic simulation (fixed timestep, seeded RNG, no drawing).
- `scenes/` — rendering and input only; they read the simulation snapshot, never decide.
- `levels/` — `LevelDef` resources plus the generator and the save/settings helpers.
- `tools/` — validator, pace meter and the test runner.
- `scenes/audio.gd` — `Audio` autoload: CC0 music bed on a `Music` bus and one-shot SFX on an
  `SFX` bus, with Música/Efectos sliders in the pause menu persisted in `user://audio.cfg`.

## Credits

- Audio: CC0 1.0 assets, sources listed in `assets/audio/CREDITS.md`.
- Fonts: Fredoka and Nunito, SIL Open Font License, in `assets/fonts/`.
- Art: original SVG in `assets/art/`, drawn to the portrait 720x1558 kit palette.
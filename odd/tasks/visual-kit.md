# Visual kit: match the Claude Design proposal

Restyle Rebaño to match the "Juego de ovejas y perros pastores" design proposal as closely as possible.

## Specs

S1 — User, verbatim: "es importante que la visualización sea lo más parecida a la propuesta". Reference: design/propuesta-ovejas/ (Main.dc.html "Juego · Nivel 10" 390x844, Victoria.dc.html, Kit.dc.html, canvas.json, screenshots in design/propuesta-ovejas/shots/: Main.png, Victoria.png, Kit.png, user_ref.png). Read the HTML/SVG source for exact shapes, sizes, colours.

S2 — Kit: palette Pradera #A0D36B, Arbusto #1F6B37, Madera #8A5A34, Crema #FFF6DF, Acento #FFCB3D, Tinta #20303A, Rojo #F2645A, Azul #3DA9F0, Verde #72C733; fonts Fredoka (titles) and Nunito (text), bundled in the project; colour + symbol per team (rojo = círculo, azul = cuadrado, verde = triángulo) on sheep, pens and counters; chunky pens with rounded fence posts and a gate stick, round bush hedges, cream cards with a dark outline and a soft drop shadow, primary (green) and secondary (cream) buttons.

S3 — Resolution: the proposal is 390x844. Set the project viewport to 720x1558 (same aspect, scale 720/390) and keep the simulation coordinates untouched (levels/*.tres unchanged): FieldView is drawn with a vertical render offset so the field sits where the proposal puts it (pens top ≈ y 233, bench top ≈ y 1226). Input and shadows must stay correct under the offset.

S4 — Game screen: header = three cream cards "NIVEL n", "OVEJAS n" (sheep icon) and a settings gear card; bench = wooden panel with a dog card per lane (front dog big on a cream card with a coloured cushion, next dog small on a dark wooden tile below). Max 3 dogs visible per lane (user, earlier: "Se verán hasta tres perros por carril"). Keep: hold = shade of the area the dog can't see, blocked-loss cycling views, shake + vibration on rejected taps.

S5 — Lane gates, user verbatim: "no son fichas, son una puerta que debe abrirse con animación. No les pongamos color, pongamoslo color madera". The strip above the dog cards in the proposal is a wooden gate per lane (no colour); it opens with an animation when the lane's front dog is released and closes after.

S6 — Victory: modal as in Victoria.dc.html (3 stars, "¡Nivel N completado!", "Las N ovejas están en su corral", per-colour summary with symbols, "Siguiente nivel" and "Repetir nivel", dog + confetti). Stars, user verbatim choice: "Por tiempo de partida" — 3/2/1 stars by game time (first release to win, pause excluded); thresholds defined per level from its sheep count and documented in README; persist the best stars per level and show them in the level select. The loss overlay gets the same card style.

S7 — User verbatim: "Sí, todo coherente (Recomendado)": restyle start, level select and options screens with the same kit (no proposal exists for them; adapt in the same style).

S8 — Tests stay green (tools/test.sh); update README.

## Tasks

- T1 (S1,S2,S3) Foundation: copy the proposal into design/propuesta-ovejas/, fonts + palette + SVG art (sheep with symbols, dogs, pens, hedges) imported into Godot, 720x1558 viewport + FieldView offset, in-field rendering restyled. Writer. Done (commit on feat/rebano, merged to main).
- T2 (S4,S5) Game HUD header cards, bench dog cards, lane gates with animation. Writer. After T1.
- T3 (S6) Victory/loss modal, stars by time, persisted best stars. Writer. After T2 (same files).
- T4 (S7) Start / level select / options restyle + new resolution. Writer. After T1, parallel to T2.

## Log

L1 — User (verbatim): "es importante que la visualización sea lo más parecida a la propuesta"
L2 — User (verbatim): "no son fichas, son una puerta que debe abrirse con animación. No les pongamos color, pongamoslo color madera"
L3 — User choices: stars "Por tiempo de partida"; restyle all screens "Sí, todo coherente (Recomendado)".
L4 — User choice (sheep size): "1" — sheep stay ~68 px drawn (`SheepArt.FIELD_PX`), simulation and `levels/*.tres` untouched.
L5 — T3 implemented inline by the parent: the writer subagent's provider quota was exhausted (Claude rate limit / monthly spend), resets 12:00 Europe/Madrid.
L6 — T3 fixes found by captures: loss band lost its title/button labels on the HUD rewrite (restored "Perdido" / "Reintentar"); `sheep_flip_test` rewritten over the pure geometry (`SheepArt.flip_scale` / `local_rect`) because Godot blocks overriding native `draw_*` outside `_draw`.

- T1 (S1,S2,S3) done: proposal copied to `design/propuesta-ovejas/`, fonts + SVG art + kit, 720x1558 viewport + `FieldView.OFFSET`, in-field rendering restyled; `test/game/kit_test.gd`, `test/game/field_offset_test.gd`.
- T2 (S4,S5,S8) done: header cards, bench cards with up to three dogs per lane, wooden lane gates that open/close (0.25 s) from the sim's `active` dog, pause menu in kit style; tests in `test/levels/bench_layout_test.gd`, `test/game/gate_test.gd`, `test/game_hud_test.gd`. Overlay band moved below the header (`Hud.HEADER_HEIGHT` 192).
- T4 (S7) done: start, level select and options restyled with the kit; `test/screens/screens_test.gd`.
- T3 (S6,S8) done: victory modal per `Victoria.dc.html` (stars pop-in, confetti, per-colour summary, "Siguiente nivel"/"Repetir nivel", dog + cushion); stars by game time (`Stars`, `StarSave`, `game.gd` `_play_ticks`), best persisted and shown in level select; loss band in card style; sheep 68 px with mirrored flip. Tests: `test/levels/stars_test.gd`, `test/levels/star_save_test.gd`, `test/game/play_timer_test.gd`, `test/game/win_modal_test.gd`, `test/game/sheep_flip_test.gd`. Suite: 163 cases green. Captures reviewed: `/tmp/cap_t3/win00000099.png` (3 stars), `win100000099.png` (1 star), `lose200000044.png` (loss band), `field00000059.png` (68 px sheep).

## Commits (branch feat/visual-kit, slice boundaries)

- C1 `62cc0f3` kit + screens (T1 fonts/art/kit + T4 restyle): 123 test cases green in an isolated worktree.
- C2 `af2a938` game screen (T1 field render + T2 header/bench/gates): 142 green. Boundary note: the kit's dog/sheep String API and its consumers (bench, hud, field_view, palette) compile as one unit, so T1's field half and T2 share this slice; `game.gd` carries the offset, timer vars and reset block without the stars logic.
- C3 `91bef96` victory + stars (T3): 163 green (= full working tree).

## Delivery

- Post-C3 fixes on the branch: `9e59447` retry button inside the loss card, `cd910b4` active-dog border + eye sight mark, `a1b1157` pen counters without shape symbols (each verified by capture; suite 163 green).
- Merged to `main` as `21496f2` (merge commit, conflicts resolved taking the branch tree, which is a verified superset of main's sim work: `git diff feat/visual-kit main` empty).
- APK: `build/rebano-debug.apk` (55.1 MB, debug-signed, arm64-v8a, VIBRATE permission), exported headless with `ANDROID_HOME=$HOME/Library/Android/sdk godot --headless --export-debug "Android" build/rebano-debug.apk` and verified with apksigner/aapt2.

# Dog lanes: one sheep per dog, queued dogs per lane

Change Rebaño so each dog herds exactly ONE sheep, and dogs wait in several lanes, queued in order.

## Specs

S1 — User, verbatim: "vamos a cambiar el juego, porque así ofrece poca participación al usuario. vamos a hacer que cada perro solo podrá llevar al redil a una oveja, pero en cada "carril" de perros habrá varios perros encolados, posiblemente de distintos colores. implementa esto"

S2 — Lanes (revised by L3): columns at the bottom of the screen. Each lane is a vertical queue: the dog about to be launched (the front unused dog, the only tappable one, larger and highlighted) is drawn on TOP, and the queued dogs below it in order (next one right under). At most 3 dogs per lane are visible (front + next two; a small "+N" if more); when the front leaves, the queue moves up. Dogs are drawn with their sprite at a clearly larger scale (front ~1.45x, queued ~1.05x), lanes well separated, rows without overlap using the whole height under the field. Lanes may mix dog colours.

S3 — A dog takes the single nearest sheep of its colour that it sees from its gate (hedges still block sight). Capacity per dog is always 1.

S4 — Exactly one dog per sheep, per colour (user choice "Exactamente uno por oveja"): no spare dogs. Pen capacity per colour = its sheep. A colour that has fewer dogs left (unused, out or queued) than sheep on the field is LOST immediately. A dog with no sheep visible is NOT spent (see S8).

S5 — The "one dog out at a time + tap queue" rule stays. The loss message names the colour that ran out of dogs.

S6 — Levels: the 10 existing levels are regenerated via levels/gen_levels.py with lanes and queues, and all are verified solvable with tools/validate_all.sh (user choice "Regenerar con el script y validar").

S7 — Tests stay green (tools/test.sh); update help/README text describing dogs, capacity or the bench.

S8 — (L6, corrects S3/S4) A dog that sees no sheep of its colour cannot be released: the tap is rejected with a shake and nothing is spent (`act` reason `no_target`); the field must be reorganised with other dogs first. A queued dog is re-checked when released; if it sees none it is skipped (`dog_skipped`) and stays unused. If nothing is out or queued and no front dog sees a sheep of its colour while sheep remain, the game is lost ("Ningún perro puede ver las ovejas que quedan"). A dog is never spent without a target. Validator actions = only valid ones.

S9 — (L7) On mobile a refused tap (`no_target`) vibrates ~60 ms along with the shake (`Input.vibrate_handheld`), unless disabled in Opciones. `Settings.vibration_enabled` (default true) persists in `user://settings.cfg`; new options screen (Vibración: Sí/No, Volver) reached from the start screen; Android VIBRATE permission enabled.

S10 — (L7, L8, L9) Holding a dog shows what it cannot see: the field zone invisible from its gate is shaded (black 0.45), computed as exact geometry (`FieldView.shadow_polygons`: per hedge the hull of its corners and their projection from the gate, clipped to the field, merged with the hedges into non-overlapping polygons; same region as `Flock.segment_blocked`), drawn with straight antialiased edges, cached per gate. The gate is marked; the sheep of the dog's colour are ringed: seen = bright ring, hidden behind a hedge = dimmed with a red dashed ring. Other sheep normal. Replaces the old dimming/focus code in `field_view.gd`.

S11 — (L8, L9) Loss by blocking (`loss_is_blocked`) with front dogs left: the field shows the sight shadow of each remaining front dog, changing to the next every 1.0 s (view timer, sim untouched); the bench frames the dog being shown with a pulsing halo; one dog stays fixed. Loss for lack of dogs of a colour shows no shadow. Holding a dog overrides the rotation while it lasts. The end overlay is a band under the header (y 100-290) so the field stays visible; Reintentar stays large.

## Tasks

- T1 (S3,S4,S5) Sim core: Dog (lane, capacity fixed 1), LevelSim lanes/front-dog gating, pick one sheep, loss rule, LevelDef data (`lane` per dog), preview, validator (orders over available fronts), tests. Writer. 
- T2 (S2) DogBench UI: lane columns, queue stacking, only front tappable, hint/badges adapted, HUD/Game wiring, tests. Writer. Depends on T1.
- T3 (S6,S7) Regenerate 10 levels, validate_all, README/docs. Writer. Depends on T1.

## Log

L1 — User (verbatim): "vamos a cambiar el juego, porque así ofrece poca participación al usuario. vamos a hacer que cada perro solo podrá llevar al redil a una oveja, pero en cada "carril" de perros habrá varios perros encolados, posiblemente de distintos colores. implementa esto"
L2 — Decisions: lanes = columns at bottom; nearest visible sheep; exactly one dog per sheep; regenerate 10 levels with script + validate.
L3 — User (verbatim): "no me gusta, los perros abajo tienen que tener más espacio y tienen que estar encolados de forma que arriba se vea el perro que se va a lanzar, y por debajo los que están encolados. Se verán hasta tres perros por carril"
L4 — User (verbatim): "hay algún problema con la mecánica, el juego termina como perdido diciendo que no hay perro rojo, pero se puede ver un perro rojo en el primer carril" (captura: nivel 10, "Ovejas: 5", redil rojo 1/3 con 2 ovejas rojas pegadas a su valla exterior izquierda, redil lima 1/2, azul 0/3; quedan 2 carriles con perros rojo+azul y azul+lima; mensaje "Te quedaste sin perros rojizo con ovejas fuera")
L5 — Analysis of L4 (tools/repro_wasted_dog.gd, level 10): not a sim bug, no rule changed. Only 1 coral dog remained for 2 coral sheep (S4 loss rule, correct), because an earlier coral dog was released with no visible sheep (a hedge blocked its sight from that gate) and was spent by rule S4; e.g. order [0,1,2,3,4,6,7]: dog 7 (gate 577,1070) sees neither sheep 1 nor 2 through the hedge at (480,900). Across all 2777 outings of level 10: 1269 had no visible sheep, 0 had a target that was not penned. Fix (S5): the loss message was misleading when a dog of the colour is still left but not enough; now "No quedan perros <color plural> suficientes para las ovejas que faltan" (hud.gd, test/game_hud_test.gd).
L6 — User chose (verbatim option): "No se puede soltar (Recomendado)" — "Si el perro no ve ovejas de su color, el toque se rechaza con un temblor y no se gasta. Hay que reorganizar el campo con otros perros antes." Implemented as S8; levels unchanged and still solvable (new ratios in README).
L7 — User (verbatim): "2 cosas más: en móvil el temblor irá acompañado de vibración (se podrá desactivar desde las opciones). Si mantenemos pulsado, se marcara lo que el perro ve, sombreando el resto"
L8 — User (verbatim): "cuando un perro no ve una oveja, no se entiende bien porqué, incluso cuando pierdes. Lo que debe mostrarse cuando dejas pulsado, es el \"cono de visión\", y cómo un obstáculo puede hacer que una oveja no sea visible. Cuando se pierda pero aún queden perros, se mostrará sus conos de visión, si queda más de un perro, se irá cambiando de la visión de perro cada segundo."
L9 — User (verbatim): "he dicho cono, pero igual la visión no es en forma de cono desde la puerta del perro. Lo que debe sombrearse es la zona invisible para el perro"
L10 — User (verbatim): "la sombra se pinta dentada, eso no mola :("

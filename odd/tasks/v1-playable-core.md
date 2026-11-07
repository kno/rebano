# v1-playable-core — «Prism Shift» (título provisional)

Juego web de puzzles con fichas de colores donde **la mecánica rota entre niveles**. Núcleo de simulación puro en TypeScript, render con PixiJS, portable después a WebView nativo (Capacitor).
Alcance v1: tres mecánicas (Blast Shooter, Loop Sort, Sand Flow) + rotación + progresión. Sin monetización, sin audio, sin arte final.

## Specs

**S1 — Rotación de mecánicas.** La progresión alterna entre mecánicas distintas; cada nivel declara una y solo una mecánica. El jugador percibe el cambio: HUD con el nombre de la mecánica activa y orden de niveles que no repite la misma mecánica dos veces seguidas.
Origen (L1): *"vamos a ir alternando entre las distintas mecánicas que tienen los distintos juegos"*.

**S2 — Núcleo compartido.** Toda mecánica modela fichas con color que se acumulan y se resuelven contra una estructura (columnas, tubos, contenedor). El núcleo aporta estado de nivel, estado `playing | won | lost`, progreso y registro de eventos; la mecánica aporta solo su acción atómica y su resolución.
Origen (L1): *"consisten en seleccionar fichas de colores y van agregándose a distintas estructuras"*.

**S3 — Mecánica A: Blast Shooter.** Basada en *This is Blast*. Tablero de 5 columnas con fichas apiladas. Rack de disparadores `{color, cargas}`. El jugador elige un disparador y una columna; el disparador dispara hacia arriba desde la base de esa columna y elimina hasta `cargas` fichas consecutivas del mismo color, empezando por la ficha más baja; se detiene en el primer color distinto. El disparador se consume aunque no elimine nada.
Victoria: tablero vacío. Derrota: rack vacío con fichas restantes.

**S4 — Mecánica B: Loop Sort.** Basada en *Water Loop*. Tubos con capas de color apiladas. Una cinta transportadora en bucle se mueve sola; el jugador elige en qué momento liberar la capa superior de un tubo para que la cinta la deposite en un tubo compatible (vacío o de su mismo color en la cima).
Victoria: cada tubo queda monocolor o vacío.

**S5 — Mecánica C: Sand Flow.** Basada en *Sand Balls*. El jugador cava un camino con el dedo sobre una masa de arena; las bolas de color caen por la gravedad y se acumulan en el contenedor. El progreso se mide por colores completados.

**S6 — Progresión.** Secuencia de niveles ordenada, con mecánica asignada por nivel, indicador de nivel actual y avance al ganar. El progreso se guarda en almacenamiento local del navegador.

**S7 — Web ahora, móvil después.** Build web jugable servido por Vite. La arquitectura debe poder envolverse en una app nativa con Capacitor sin reescribir lógica: input touch-first (pointer events como camino principal), escalado por `devicePixelRatio`, layout responsive en vertical y sin APIs exclusivas de escritorio.
Origen (L2): *"aunque ahora lo quiero para navegador, quiero poder portarlo para mobile app, aunque sea incrustado, dime las opciones"*.

**S8 — Stack.** Vite + TypeScript estricto + PixiJS como único renderer, con lógica de juego propia (sin motor de juego).
Origen (L6): stack elegido `PixiJS + lógica propia`.

**S9 — Simulación pura y verificable.** Toda regla de juego vive en módulos sin DOM, sin canvas y sin tiempo real obligatorio, de modo que se pueda probar sin navegador (`vitest`). El render solo proyecta el estado y reproduce eventos; nunca decide reglas.
Derivada de S7 + S8 y del mandato de desarrollo test-first.

**S10 — Repositorio propio.** El proyecto vive en su propio repositorio git en `/Volumes/Externo/games`, independiente del repositorio del disco externo.
Origen (L5): *"Crear un repo propio en games/"*.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|----|-------|-------|------|--------|
| T1 | Andamiaje: Vite, TypeScript estricto, PixiJS, vitest, estructura `core/ mechanics/ render/` | S8, S10 | inline | `chore: scaffold project` |
| T2 | Núcleo de simulación: contrato `Mechanic`, RNG determinista, estado de nivel, eventos, progreso | S2, S9 | inline | `feat: simulation core contract` |
| T3 | Shell de render: canvas Pixi escalado por DPR, layout lógico, input por puntero, bucle | S7, S9 | inline | `feat: render shell` |
| T4 | Mecánica Blast Shooter: generador de niveles resoluble, resolución de disparo, vista, HUD | S3 | inline | `feat: blast shooter mechanic` |
| T5 | Mecánica Loop Sort con cinta en bucle | S4 | inline | `feat: loop sort mechanic` |
| T6 | Mecánica Sand Flow con caída por gravedad | S5 | inline | `feat: sand flow mechanic` |
| T7 | Rotación y progresión: secuencia de niveles, transición, guardado local | S1, S6 | inline | `feat: level rotation and progression` |
| T8 | Pulido y verificación: juice, chequeo en viewport móvil, documentación de ejecución | S7 | inline | `docs: run and port guide` |

## Log

**L1 (petición original, verbatim):**
> Hola, hola, creo que empecemos a crear un juego basado en otros juegos móviles que consisten en seleccionar fichas de colores y van agregándose a distintas estructuras, etcétera. Pero la diferencia aquí es que en esos juegos la mecánica es siempre la misma, aunque se van añadiense, pero en este juego vamos a ir alternando entre las distintas mecánicas que tienen los distintos juegos.

**L2 (verbatim):** *"aunque ahora lo quiero para navegador, quiero poder portarlo para mobile app, aunque sea incrustado, dime las opciones"*

**L3 (verbatim):** *"Tres mecánicas + rotación + progresión"*

**L4 (verbatim):** *"las mecánicas son como de los juegos bounce blast, this is blast, water loop, sand, ants, etc..."*

**L5 (verbatim):** *"Crear un repo propio en games/"*

**L6 (decisión de stack):** `C. PixiJS + lógica propia`.

**L7 (decisión de trío):** `Blast Shooter + Loop Sort + Sand Flow`.

**L8 (investigación de referencias):** Bounce Blast = lanzador de bolas con rebotes y combos en cadena. This is Blast (Voodoo) = rejilla de disparadores con contador que se colocan en 5 huecos y disparan hacia arriba contra fichas del mismo color. Water Loop = water sort sobre cinta transportadora en bucle que se mueve sola. Sand = bolas de arena que caen por un camino cavado. Ants = colonia que transporta cubos de color.
Eje común detectado: acción atómica de un dedo → resolución en cadena → estructura que se llena o se vacía. Ese eje es el núcleo compartido de S2.

**L9 (arquitectura acordada):** simulación pura (`src/core`, `src/mechanics`) → render como proyección (`src/render`) → datos de nivel declarativos. Regla: el render nunca decide, la simulación nunca dibuja. Motivo: permite test-first headless y hace de la rotación de mecánicas configuración en lugar de refactor.

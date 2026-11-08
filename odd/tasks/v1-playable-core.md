# v1-playable-core — «Prism Shift» (título provisional)

Juego web de puzzles con fichas de colores donde **la mecánica rota entre niveles**. Núcleo de simulación puro en TypeScript, render con PixiJS, portable después a WebView nativo (Capacitor).
Alcance v1: tres mecánicas (Blast Shooter, Loop Sort, Sand Flow) + rotación + progresión. Sin monetización, sin audio, sin arte final.

## Specs

**S1 — Rotación de mecánicas.** La progresión alterna entre mecánicas distintas; cada nivel declara una y solo una mecánica. El jugador percibe el cambio: HUD con el nombre de la mecánica activa y orden de niveles que no repite la misma mecánica dos veces seguidas.
Origen (L1): *"vamos a ir alternando entre las distintas mecánicas que tienen los distintos juegos"*.

**S2 — Núcleo compartido.** Toda mecánica modela fichas con color que se acumulan y se resuelven contra una estructura (columnas, tubos, contenedor). El núcleo aporta estado de nivel, estado `playing | won | lost`, progreso y registro de eventos; la mecánica aporta solo su acción atómica y su resolución.
Origen (L1): *"consisten en seleccionar fichas de colores y van agregándose a distintas estructuras"*.

**S3 — Mecánica A: Blast Shooter.** Basada en *This is Blast*. Tablero de 5 columnas con fichas apiladas. Rack de disparadores `{color, cargas}`, donde `cargas` es cuántas fichas puede romper ese disparador. **Un solo toque sobre un disparador lo lanza**: se apunta solo a la columna donde rompe más fichas (empate: la columna más a la izquierda), dispara desde la base de esa columna y elimina hasta `cargas` fichas consecutivas del mismo color, empezando por la ficha más baja y deteniéndose en el primer color distinto.
Si ninguna columna tiene su color en la base, el disparador no se consume y el toque no hace nada.
Victoria: tablero vacío. Derrota: ya no queda ningún disparador capaz de limpiar una columna.
El generador solo emite niveles que el auto-apuntado puede terminar, porque el jugador nunca elige columna.

**S4 — Mecánica B: Tube Sort.** Basada en *Water Sort*, que es el puzzle de tubos que todo el mundo entiende sin tutorial. Tubos con capas de color apiladas. **Dos toques: uno para elegir el tubo origen y otro para elegir el destino**; se vierte toda la tirada de capas iguales de la cima que quepa en el destino. Un tubo solo acepta un color que ya muestre en la cima, o cualquiera si está vacío. Sin temporizador y sin cinta: nada que explicar.
Victoria: cada tubo queda vacío o lleno de un solo color. Derrota: no queda ningún vertido legal.
El generador prueba el nivel con un solver antes de emitirlo, así que ningún nivel es imposible.

**S5 — Mecánica C: Sand Flow.** Basada en *Sand Balls*, con economía. La rejilla tiene roca excavable, **bedrock indestructible** y granos de color que caen una celda por paso hasta el colector. El jugador arrastra el dedo para excavar, y **cada excavación gasta una de un presupuesto limitado** (`digBudget`). El nivel exige una **cuota** de granos (`quota`); el progreso es granos recolectados sobre cuota.
Victoria: alcanzar la cuota. Derrota: no queda excavación posible y nada puede seguir cayendo, sin haber alcanzado la cuota.
Una columna queda libre solo si se quitan todas sus rocas, así que su coste es exacto y el generador puede garantizar, antes de emitir el nivel, que la cuota es pagable con el presupuesto concedido.

**S6 — Progresión.** Secuencia de niveles ordenada, con mecánica asignada por nivel, indicador de nivel actual y avance al ganar. El progreso se guarda en almacenamiento local del navegador.

**S11 — Capa de producto.** El juego necesita puerta y presencia, no solo niveles: pantalla de título con acceso a los niveles desbloqueados, lenguaje visual común a las tres mecánicas (fichas con volumen y sombra, paneles, botones con relieve), escenario pintado a sangre completa y retorno al menú desde el juego.
Origen (L18): *"Los juegos se ven de aficionados, no hay texturas, no hay escenario, no hay menú"*.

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
| T1 | Andamiaje: Vite, TypeScript estricto, PixiJS, vitest, estructura `core/ mechanics/ render/` | S8, S10 | inline | `5b2c3be` |
| T2 | Núcleo de simulación: contrato `Mechanic`, RNG determinista, estado de nivel, eventos, progreso | S2, S9 | inline | `0d866ca` |
| T3 | Shell de render: canvas Pixi escalado por DPR, layout lógico, input por puntero, bucle | S7, S9 | inline | `804c749` |
| T4 | Mecánica Blast Shooter: generador de niveles resoluble, resolución de disparo, vista, HUD | S3 | inline | `f52adf4` |
| T5 | Mecánica Tube Sort (sustituye a Loop Sort en L17) | S4 | inline | `318c16c` → sustituida |
| T6 | Mecánica Sand Flow con caída por gravedad | S5 | inline | `906d853` |
| T7 | Rotación y progresión: secuencia de niveles, transición, guardado local | S1, S6 | inline | `906d853` |
| T8 | Pulido y verificación: juice, chequeo en viewport móvil, documentación de ejecución | S7 | inline | este commit |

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

**L10 (decisión, Loop Sort):** un solo tipo de movimiento `tap-tube` con doble lectura decidida por el estado: si el punto de descarga está libre, tocar carga; si sostiene una capa, tocar suelta. Se descartó la alternativa de interpretar el toque como carga cuando la capa no encaja, porque permitiría cargar sin querer. El fin de partida se detecta como callejón sin salida (nada que cargar y nada que se pueda soltar), nunca por tiempo.

**L11 (decisión, Sand Flow):** la mecánica no tiene estado de derrota. Toda la roca es excavable, así que un nivel siempre es resoluble; `status` solo devuelve `won` o `playing`. El arrastre se envía como un `dig` por celda y solo cuando la celda es roca, para no inundar la simulación de movimientos rechazados.

**L12 (decisión, progresión):** la regla de avance salió del bucle de render a una función pura `advanceAfter()`, para que el salto de nivel y el desbloqueo queden fijados por tests sin necesidad de navegador.

**L13 (verificación observada):**
- `npx vitest run` → 4 archivos, 54 tests en verde (blast 21, loop sort 15, sand flow 13, progresión 5).
- `npx tsc --noEmit` → sin salida (TypeScript estricto, `noUncheckedIndexedAccess`).
- `npx vite build` → correcto.
- Render verificado con capturas headless de Chrome sobre `vite preview` en los niveles 1, 2, 4 y 6: las tres mecánicas dibujan y la rotación cambia la mecánica y el HUD.
- Incidencia corregida durante la verificación: el escalado se calculaba con el tamaño de canvas anterior al primer frame y desbordaba; ahora se recalcula por frame desde `canvas.clientWidth`.
- Sin verificar por ejecución: el gesto completo de toque/arrastre con puntero real y la transición ganar → siguiente nivel. Ambas dependen de código tipado y corto, pero no hay captura de eventos de entrada en el arnés usado (el CDP del Chrome del sistema quedó descartado para no interferir con la sesión del navegador del usuario). Verificación manual pendiente: `npm run dev`.

**L18 (cambio de requisito, verbatim):** *"Los juegos se ven de aficionados, no hay texturas, no hay escenario, no hay menú, son demasiado triviales loop sort no tiene sentido"*
Diagnóstico aceptado: lo entregado era un motor de reglas con rectángulos planos. Faltaba la capa que convierte un prototipo en un producto: puerta de entrada, presencia visual y dificultad.
Ejecutado en este cambio (S11):
- `src/render/backdrop.ts`: escenario procedural (lavado vertical, blooms de color, retícula tenue, viñeta y grano) pintado una vez en un canvas y usado como sprite a sangre completa; sin assets externos.
- `src/render/skin.ts`: vocabulario visual único — `drawToken`, `drawPlate`, `drawButton`, `drawShadow` con rampa de luz, bisel y sombra apilada, sin filtros. Las tres mecánicas lo comparten.
- `src/render/menu.ts`: pantalla de título con PLAY, fichas de nivel por mecánica, candados y pista de nivel.
- HUD con botón de retorno al menú; el panel de fin de nivel ofrece NEXT/RETRY y MENU en vez de "toca en cualquier sitio".
- Nivel 1 deja de ser un tutorial de cuatro toques: cinco columnas y pilas reales.
Sigue pendiente de S11: objetivos secundarios (movimientos, estrellas) y calibración fina de dificultad. "Demasiado trivial" solo está mitigado, no resuelto.
Verificación: 79 tests en verde, `tsc` limpio, build correcto, capturas de menú, nivel 1 (blast), nivel 2 (tube sort) y nivel 3 (sand flow) revisadas; el fondo cubre el letterbox y `?level=1` abre el nivel, no el menú.

**L17 (cambio de requisito, verbatim):** *"loop no dios que entienda eso"*
Decisión: eliminar Loop Sort. La cinta que inventé no se entendía, y su gesto de doble lectura (tocar a veces carga, a veces suelta) era un obstáculo, no una mecánica. Se sustituye por el water sort clásico (`src/mechanics/tube-sort/`), que es el estándar del género: dos toques, origen y destino, sin temporizador.
Lo que se conserva del trabajo anterior: capas, reglas de aceptación y solidez del modelo de tubos. Lo que se añade: un solver de búsqueda en profundidad con estados canónicos que **prueba que el nivel se puede terminar antes de emitirlo**, y que el test usa para jugar la solución completa y verificar la victoria.
Verificación: 79 tests en verde (13 de tube sort), `tsc` limpio, build correcto, nivel 5 revisado en captura: 3 tubos mezclados, 2 vacíos y la pista de dos toques.

**L16 (cambio de requisito, verbatim):** *"en el sandbox no tiene sentido, siempre se pasa, no hay juego"*
Diagnóstico aceptado: la versión anterior no tenía escasez ni riesgo (excavar era gratis, todo grano llegaba siempre al colector y no existía derrota), así que la estrategia óptima era arrastrar el dedo por toda la roca. Era un juguete, no un puzzle.
Corrección ejecutada: presupuesto de excavaciones, bedrock indestructible que condena columnas enteras, cuota de granos y derrota real. El generador calcula el plan más barato que alcanza la cuota y concede ese coste más un margen, de modo que todo nivel emitido es pagable.
Verificación: 77 tests en verde (13 de sand flow nuevos o reescritos), `tsc` limpio, build correcto, nivel 6 revisado en captura con bedrock marcado, colector por color y contador `DIGS 7 / 7`.

**L15 (cambio de requisito, verbatim):** *"en el blash shooter cuando pinchas en uno de los bloques de abajo, debe lanzarse automáticamente para romper el superior disponible"*
Decisión sobre el apuntado (elegida por el usuario): la columna donde el disparador rompe más fichas, con desempate por la más a la izquierda. Consecuencias aceptadas y ejecutadas: el paso "elegir columna" desaparece del gesto; un disparador sin objetivo ya no se consume; la derrota pasa a ser "ningún disparador puede limpiar nada", no "se agotó el rack"; y como el jugador ya no elige columna, el generador verifica por simulación que el orden del rack basta para terminar el nivel y resortea si no.
Verificación: 66 tests en verde (11 nuevos o ajustados sobre blast), `tsc` limpio, build correcto, render de nivel 1 revisado en captura. El gesto real sigue sin verificarse por ejecución de eventos de entrada.

**L14 (unidad delegada):** el intento de delegar la mecánica Sand Flow a un escritor subordinado fue rechazado por el gate de autoridad Git de la sesión (el HEAD del repositorio se había movido con los commits previos). Se ejecutó inline y se reporta como fallback.

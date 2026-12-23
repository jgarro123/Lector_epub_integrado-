# 010 · Una nota te encuentra y el cajón general

Estado: en curso (Claude, sesión de experiencia, por encargo de Juan del 2026-12-23): el fichero está programado; faltan las pruebas conjuntas
Rama: `claude/cajon-general`. Las pruebas se escriben, pero las ejecuta la sesión coordinadora (CLAUDE.md)
Integrar: sí
Publicar: no
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Qué está hecho (Claude, 2026-12-21, por encargo de Juan)
- **La elección y el relato:** `app/src/core/sorpresa.ts` (`elegirNota`, `relato`), con sus pruebas. Sustituye a los puntos 1 y 2.
- **El mazo de NOTAS y la fichita diaria de LIBROS:** `app/src/pantalla-sorpresa.ts` y `e2e/sorpresa.spec.ts`.
- **«Leer ahí»** abre el libro como una visita: no cambia el avance ni «Leyendo ahora» hasta que se pasa una página.
- `vistaEn` se guarda en la tabla `datos` (`notas-vistas`) y no pasa por la cola de Drive.
- La pestaña NOTAS ya se ve. Lo que se decidió está en la especificación, §8.3 «D ter».

- **El fichero de todas las notas (2026-12-23):** `app/src/core/fichero.ts`, `app/src/pantalla-fichero.ts` y
  `e2e/fichero.spec.ts`. Lo que se decidió está en la especificación, §8.3 «D quater».

**Queda por hacer:** ejecutar las pruebas junto con los demás trabajos y probarlo en la tablet con las notas de verdad.

**Cómo se llega (coordinación, 2026-12-23; Juan delegó la decisión y puede cambiarla):** la nota que te encuentra sigue siendo lo
primero de NOTAS. Debajo, una sola línea discreta, «Todas tus notas», abre el fichero. Sin conteos ni cifras.

## Objetivo
La sorpresa que Juan imaginó desde el principio: al entrar a NOTAS, **una nota suya lo encuentra**, con su contexto
(«la escribiste hace dos años, en la tablet»). Debajo está el fichero de todas sus notas, de todos los libros. Además,
una vez al día, una fichita discreta asoma en LIBROS.

## Contexto
- La especificación §2.2.1 («El cajón» y el requisito 3, `vistaEn` local) y §8.3, puntos 2.3 D y 2.4 (pestaña NOTAS,
  y la fichita diaria en LIBROS).
- Reutiliza:
  - de la 003: `filtrarMapa` o su lógica de texto sin tildes, y «saltar no es leer»;
  - de la 009: la pestaña NOTAS y el mecanismo de hojas;
  - los nombres de los equipos, de los archivos `dispositivos`.
- **Registrar no es mostrar** (2.4): el contexto se cuenta como relato, no como cifras.
- **Un subrayado solo, sin comentario, es una nota completa** (Juan, 2026-12-18; §2.2.1 y 2.3 D). En muchas épocas
  Juan subrayaba sin tiempo para comentar, y esos subrayados valen tanto como sus reflexiones. Entran en la sorpresa y
  en el fichero **con el mismo peso**. Su cita es el contenido que se muestra.

## Qué hacer

### 1. Núcleo: `app/src/core/cajon.ts` (puro)
- `elegirNotaAlAzar(notas, vistas, ahora, azar)` elige **con criterio**:
  - **entran los subrayados, con o sin comentario, con el mismo peso**, además de las notas al margen, las de
    capítulo, los marcadores con nota y las entradas del cuaderno;
  - no entran los marcadores sin nota (no tienen texto que mostrar), las borradas ni las de Claude (esas llegan en la
    fase 5);
  - **no favorezcas** las notas comentadas sobre los subrayados solos: el criterio es solo la antigüedad y el tiempo
    sin verse;
  - **el azar es en el tiempo**, tal como lo define la especificación §8.3, punto «D bis. El azar en el tiempo».
    Síguela al pie de la letra:
    1. sortear un momento: con probabilidad 0,2, una edad uniforme dentro de las últimas 8 semanas; si no,
       `u · H` con `u = 1 − (1 − r)^(1 / 0,7)`;
    2. tomar la nota con el `creadoEn` más cercano a ese momento;
    3. el descanso: saltar la última mostrada y las vistas en los últimos 30 días;
  - los parámetros van en una constante exportada y documentada,
    `AZAR = { probReciente: 0.2, ventanaRecienteDias: 56, sesgoPasado: 0.7, descansoDias: 30 }`, y la función los
    recibe opcionalmente para poder probar otros;
  - **nunca repite la última mostrada**;
  - el azar se inyecta (`azar: () => number`) para poder probarlo.
- `contextoDeNota(nota, libro, dispositivos, ahora)` devuelve un relato: «La escribiste hace dos años, en la tablet,
  en el capítulo 4 de *Cien años de soledad*». Las fechas son humanas: hoy, ayer, hace 3 semanas, en marzo, hace dos
  años. **Sin porcentajes ni conteos.** Para un subrayado solo, el relato dice «Lo subrayaste…».

### 2. `vistaEn`, local y sin sincronizar
- Una tabla o clave local por nota, con la fecha en que se mostró por última vez en la sorpresa. **No viaja a Drive.**
- Si hace falta una versión nueva de IndexedDB, migra sin perder datos y pruébalo.

### 3. La pestaña NOTAS
- Arriba, `article#nota-te-encontro`:
  - la cita (si tiene), el contenido, el libro con su color y el relato del contexto. En un subrayado solo, **la cita
    es la protagonista**: grande, como una ficha completa, no como una nota a la que le falta algo. Que no se vea
    ningún «sin comentario» ni un hueco vacío;
  - `button#btn-otra-nota` («Otra»), que elige otra;
  - `button#btn-ir-a-nota` («Leer ahí»), que abre el libro y **salta** al pasaje con la nota abierta.
- Debajo, el fichero de todas las notas, en `div#fichero-notas`. Incluye **todo lo marcado**, también los subrayados
  solos y los marcadores sin nota, como el cajón del libro:
  - filtros por libro (`select#filtro-libro` o fichas), por tipo (los de la 003) y una búsqueda de texto sin tildes ni
    mayúsculas;
  - orden por fecha, de la más reciente a la más antigua;
  - cada ficha: `li.ficha-nota[data-nota-id][data-libro]`, con el extracto, el libro y la fecha humana. Tocarla hace
    lo mismo que «Leer ahí».
- Sin notas: una invitación («Tus notas aparecerán aquí cuando subrayes y escribas al leer»), no una disculpa.

### 4. La fichita diaria en LIBROS
- `aside#sorpresa-diaria`, arriba de la biblioteca: «Una nota te encontró», con un extracto corto. Tocarla lleva a
  NOTAS con esa misma nota. Tiene una × para descartarla.
- Sale **como máximo una vez al día local**. Si se descarta, no vuelve ese día. Sin notas elegibles, no aparece.

### 5. Estilo
Funcional, en el bloque PROVISIONAL. La sesión de diseño viste la ficha de la sorpresa, que tiene prototipo en
`diseno/prototipos/d-notas.html`.

## Criterios de aceptación
- [ ] Con varias notas, la elegida favorece las antiguas y las no vistas, y nunca repite la anterior.
- [ ] Un subrayado sin comentario puede salir en la sorpresa con el mismo peso que una nota comentada, y se ve
      completo, con la cita como protagonista.
- [ ] El fichero muestra también los subrayados solos.
- [ ] El contexto se lee como una frase humana, sin cifras de medición.
- [ ] «Leer ahí» abre el libro, salta al pasaje y abre la nota sin guardar la posición.
- [ ] El fichero filtra por libro, tipo y texto en todos los libros.
- [ ] La fichita diaria aparece una vez al día y respeta el descarte.
- [ ] `vistaEn` no aparece en ningún archivo que viaje a Drive.
- [ ] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias (`core/cajon.test.ts`):
  - con un azar fijo: qué `r` lleva a la rama reciente y qué edad produce la rama del pasado;
  - **estadística**, con un azar sembrado, `descansoDias: 0` (para medir la distribución pura) y unas 10 000 elecciones
    sobre un historial simulado de 3 años con una nota por día:
    - de las últimas 8 semanas sale alrededor del 23 % (entre el 19 % y el 27 %);
    - la mitad más antigua del historial recibe alrededor del 49 % (entre el 45 % y el 53 %);
    - cada trimestre recibe al menos una elección.

    Usa tolerancias holgadas para que la prueba no falle por azar;
  - una época con 300 notas en un mes no gana a un año con 10 notas más de lo que da su duración;
  - un historial más corto que la ventana reciente es uniforme;
  - el descanso: una nota vista hace 10 días no sale si hay otra disponible;
  - un subrayado sin comentario es elegible y pesa igual que una nota comentada de la misma edad;
  - que no repite;
  - la exclusión de los tipos que no entran;
  - las fechas humanas en los bordes (ayer, el cambio de año, hace mucho);
  - el relato con y sin nombre de equipo.
- Unitarias de sincronización: `vistaEn` nunca entra en los lotes.
- E2E (`e2e/cajon-general.spec.ts`):
  1. Dos libros con notas.
  2. Abrir NOTAS: hay una nota con su relato. Pulsar «Otra»: cambia.
  3. «Leer ahí» abre el libro correcto en el pasaje, con la posición guardada intacta.
  4. Filtrar el fichero por libro y buscar un texto.
  5. Fichita diaria: aparece, se descarta y no vuelve ese día (con el reloj simulado).

## Fuera de alcance
- Las notas de Claude y las consultas (fase 5).
- Las etiquetas y los enlaces.
- El registro.
- El diseño visual.

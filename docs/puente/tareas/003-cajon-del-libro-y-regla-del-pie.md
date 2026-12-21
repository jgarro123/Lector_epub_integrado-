# 003 · Cajón del libro, regla del pie y datos del mapa (rehecha el 2026-12-17)

Estado: revisada (Claude, 2026-12-21: informe leído, código leído en parte y recorrido en Edge; prueba en la tablet pendiente)
Rama: codex/003-cajon-del-libro (desde la rama de la 009)
Integrar: sí
Publicar: no (Juan decide)
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Desde dentro de un libro, ver y recorrer **todo** lo que marcaste: subrayados, notas, marcadores y cuaderno. Se entra
por un cajón simple, el historial del libro. La espina de pescado vendrá después, sobre los datos que deja esta tarea.

## Contexto
- La especificación §8.3, «2.3 Encontrar y recuperar», puntos A, B y C. **Léela entera antes de empezar.**
- Cambió respecto a la versión anterior de esta tarea:
  1. La regla ya no abre la espina, sino el **cajón del libro**.
  2. **No construyas la espina.** La sesión de diseño hará prototipos horizontales y después irá una tarea aparte
     para dibujarla.
  3. **Saltar no cuenta como leer.** Antes la tarea decía lo contrario.
- Tipos que entran: `subrayado`, con o sin `contenido`; `nota_margen`; `nota_capitulo`; `marcador`, con o sin nota;
  y `nota_libro`, que son las entradas del cuaderno y no tienen ancla.
- **Un subrayado solo, sin comentario, es una nota completa** (Juan, 2026-12-18): su ficha muestra la cita como
  protagonista, sin «sin comentario» ni huecos vacíos.
- Están tu `hojas-notas.ts` (capítulo, cuaderno, marcadores) y el menú `#menu-notas` de la barra.

## Qué hacer

### 1. Núcleo: `app/src/core/mapa.ts` (puro, sin pantalla)
- `construirMapa(notas, capitulos)` devuelve los capítulos (`{etiqueta, desde, hasta}` en fracciones). Cada uno lleva
  sus marcas ordenadas por fracción: `{notaId, tipo, fraccion, color?, estilo?, cita?, extracto?, tieneNota, creadoEn}`.
  - Entran los subrayados (con o sin nota), las notas al margen, las de capítulo (al inicio de su capítulo) y los
    marcadores (con o sin nota).
  - Las entradas del cuaderno van aparte, en `mapa.cuaderno`, de la más reciente a la más antigua.
  - No entran las notas borradas ni las de otro libro.
  - `extracto`: las primeras ~80 letras del contenido, sin Markdown. `cita`: recortada a ~120 letras.
  - Una marca cae en el capítulo cuyo rango contiene su fracción. Sin capítulos, todo va en uno sin título.
- `filtrarMapa(mapa, {tipos?, colores?, texto?})`:
  - `texto` ignora mayúsculas y tildes y busca en la cita y en el contenido;
  - los tipos de la interfaz son Subrayados, Notas, Marcadores y Cuaderno. Documenta cómo se traducen a los tipos
    del modelo. «Notas» reúne al margen, de capítulo y los subrayados con nota.
- `ordenarPorFecha(mapa)`: una lista plana por `creadoEn`, de la más reciente a la más antigua.
- `marcasDeRegla(mapa)`: lo mínimo para dibujar la regla, `{fraccion, tipo, tieneNota, color?}`.
- Esta API la usarán la espina y el cajón general. Mantenla pura y bien probada.

### 2. Lector: capítulos y saltos
- `capitulos(): {etiqueta, fraccion, href}[]`, a partir de `book.toc` y de las fracciones de sección de foliate. Si no
  hay una forma limpia, cuenta en el informe lo que encontraste.
- `saltarA(nota)`:
  - una nota de capítulo (CFI sin rango) navega con `goTo(vista.resolveCFI(cfi).index)` y conserva el CFI tal cual;
  - el resto usa `goTo(cfi)`.
- **Saltar no es leer** (punto A de la especificación):
  - Después de un salto no se guardan ni la posición ni los días de lectura. Hay que recordar el punto de partida.
  - Se muestra `button#btn-volver-salto` («← Volver a donde ibas»). Al tocarlo vuelve al punto de partida.
  - El salto se vuelve lectura cuando la persona pasa página por su cuenta: ahí se guardan la posición y el día,
    y el botón desaparece.
  - Dos saltos seguidos conservan el punto de partida original.
  - Deja una función reutilizable: la usarán la lupa (007), la espina y los marcadores.

### 3. El cajón del libro (vista funcional)
- **Ajuste del 2026-12-18 (§8.3, 2.4):** el botón de notas de la barra (`#btn-notas`) abre el cajón **directamente**,
  y también se abre al tocar la regla. **El menú `#menu-notas` desaparece.** Lo que tenía pasa al cajón:
  - «Nota de este capítulo»: `button#btn-cajon-capitulo`, que abre `#hoja-capitulo` del capítulo actual;
  - «Nueva entrada de cuaderno»: `button#btn-cajon-cuaderno`, que abre el cuaderno con una entrada nueva;
  - «Ver marcadores» pasa a ser el filtro Marcadores;
  - «Marcar esta página» se hace doblando la esquina, ya resuelto en la 009.

  Si `#hoja-marcadores` queda sin uso, retírala. Ajusta las pruebas que usaban el menú.
- Con la pantalla horizontal y al menos 900 px de ancho, el cajón sale como panel lateral derecho; si no, desde abajo.
  Usa el mecanismo de hojas de la 009.
- Va en `section#hoja-cajon-libro.hoja.hoja-notas`, con `#titulo-cajon-libro` (el título del libro y el total) y
  `#btn-cerrar-cajon-libro`. Lleva:
  - `#filtros-cajon` con los botones de tipo `button.filtro-tipo[data-tipo][aria-pressed]`, una fila de colores
    `button.filtro-color[data-color][aria-pressed]` (solo los que existen en el libro) y `input#buscar-cajon[type=search]`;
  - `#orden-cajon`, con dos botones: Posición (por defecto) y Fecha;
  - `div#lista-cajon`:
    - por posición: `section.capitulo-cajon[data-capitulo]` > `h3` + `ol` >
      `li.marca-cajon[data-nota-id][data-tipo][data-con-nota]` > `button.ficha-cajon` con la cita (o el extracto), el
      color en `--color` y, si tiene nota, el extracto en `.ficha-extracto`;
    - el grupo del cuaderno va al final, en `section.capitulo-cajon[data-capitulo="cuaderno"]`;
    - por fecha: una sola `ol`, cada ficha con su fecha y su capítulo;
  - `#cajon-vacio` («Aún no has marcado nada en este libro») y `#cajon-sin-resultados` cuando un filtro no deja nada;
  - un interruptor «Lista | Espina» (`#vista-cajon`): «Espina» se ve, pero dice «Pronto» y no hace nada. Lo
    activará la tarea de la espina.
- Tocar una ficha:
  1. guarda cualquier nota pendiente;
  2. cierra el cajón;
  3. hace `saltarA(nota)`;
  4. abre su globo, o su hoja si es de capítulo o un marcador con nota.

  Una entrada del cuaderno abre el cuaderno.
- Se actualiza al crear, editar o borrar notas, también si llegan por la sincronización.

### 4. La regla del pie
- `div#regla-lectura`, con `role="button"` y `aria-label="Ver todas tus marcas"`. Va en el pie, junto a `#progreso`
  o en su lugar.
  - `span.regla-decena` ×9.
  - Cada marca: `span.regla-marca[data-tipo][data-con-nota]`, con `--fraccion` y `--color`.
  - La posición actual: `span.regla-actual` con `--fraccion`.
- Se repinta con cada cambio de notas y cada `relocate`. Tocarla abre el cajón del libro. Oculta en la biblioteca.

### 5. Estilo
Funcional y mínimo, con las variables del tema, en el bloque PROVISIONAL de `styles.css`. La sesión de diseño lo viste.

## Criterios de aceptación
- [x] El cajón lista todos los tipos (también los subrayados y los marcadores sin nota, y el cuaderno), agrupados por
      capítulo y ordenados por posición o por fecha.
- [x] Los filtros por tipo, color y texto funcionan combinados. El texto ignora tildes y mayúsculas.
- [x] Tocar una ficha lleva al pasaje y abre su nota. Una nota de capítulo abre su hoja en ese capítulo. El cuaderno
      abre el cuaderno.
- [x] Después de un salto no cambian ni la posición guardada ni los días. «Volver a donde ibas» regresa. Pasar
      página convierte el salto en lectura.
- [x] La regla muestra las marcas y la posición, y abre el cajón.
- [x] Funciona en el modo compacto (celular en horizontal) sin tapar el libro de forma permanente.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias (`core/mapa.test.ts`):
  - agrupación y orden;
  - qué entra y qué no;
  - el cuaderno aparte;
  - libro sin capítulos;
  - recortes de la cita y del extracto;
  - `filtrarMapa` con tildes y mayúsculas;
  - `ordenarPorFecha`;
  - `marcasDeRegla`.
- E2E (`e2e/cajon-libro.spec.ts`):
  1. Subrayar en el capítulo 1 sin nota y en el capítulo 2 con nota. Añadir un marcador y una entrada de cuaderno.
  2. Abrir el cajón y ver los cuatro elementos agrupados.
  3. Filtrar por Marcadores. Buscar un texto con tilde escrito sin ella.
  4. Tocar la ficha del capítulo 2: el libro va allí y abre la nota.
  5. Comprobar que el progreso guardado no cambió.
  6. Volver a donde iba.
  7. Saltar otra vez, pasar página y comprobar que ahora sí se guarda.

## Fuera de alcance
- El dibujo de la espina y su orientación horizontal, que van en una tarea aparte después del prototipo.
- El cajón general, la lupa (007) y la biblioteca (008).
- Etiquetas y enlaces.
- Hojear.

## Notas
- En el informe, apunta el marcado final exacto: la sesión de diseño lo vestirá a partir de ahí.
- En el informe, describe también la forma de `construirMapa`: la espina la usará tal cual.

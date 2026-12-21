# 009 · Navegación: lectura limpia, toques, esquina y fichero con pestañas

Estado: revisada (Claude, 2026-12-21: informe y código leídos; los toques laterales se quitaron después por decisión de Juan, f71e180)
Rama: codex/009-navegacion (desde la rama de la 006)
Integrar: sí
Publicar: no
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Dar a la app su esqueleto definitivo de navegación antes de añadir más pantallas: leer sin nada encima, mostrar las
barras solo cuando se piden, marcar la página doblando la esquina y organizar el exterior como un fichero de tres
pestañas.

## Contexto
- La especificación §8.3, «2.4 Arquitectura de la experiencia». **Léela entera.**
- Ya existe:
  - el modo compacto (`modo-compacto.ts`, `ALTO_COMPACTO`, la pestaña «MI»), que oculta las barras en pantallas bajas;
  - el menú de notas (`#menu-notas`), los marcadores de página (v0.3.4) y el panel de Drive;
  - `docs/diseno.md` §7 bis, «Pantallas bajas».
- La 003 (el cajón del libro) va después y se apoya en el mecanismo de hojas que dejas aquí.

## Qué hacer

### 1. Lectura limpia en todos los dispositivos
- El comportamiento del modo compacto pasa a ser **el normal en cualquier tamaño**: al leer, la barra y el pie están
  ocultos.
- Las barras se muestran **encima** del libro sin moverlo, para que no se vuelva a paginar.
- Se ocultan al pasar página o tras 5 s sin tocarlas, salvo con una hoja, un globo o una selección abiertos.
- La pestaña «MI» se retira: la reemplaza el toque en el centro.

### 2. Zonas de toque dentro del libro (el iframe de foliate)
- El tercio izquierdo pasa a la página anterior y el tercio derecho a la siguiente. El tercio central muestra u oculta
  las barras. En los libros de derecha a izquierda, se invierten los lados.
- **Prioridades:** antes que la zona tocada van, en este orden:
  1. tocar una marca existente, que abre su globo como hoy;
  2. un enlace del libro;
  3. una selección en curso, que no la interrumpe ningún toque.
- Deslizar sigue pasando página, como hoy con foliate.

### 3. Marcador = doblar la esquina
- Un área de unos 44 × 44 px en la esquina superior derecha de la página. Un toque la dobla, creando el marcador como
  hoy «Marcar esta página». Otro toque la desdobla, con un borrado lógico.
- La esquina doblada se ve en las páginas marcadas: `#esquina-pagina[data-doblada]`. Se actualiza en cada `relocate`.
- Retira «Marcar esta página» del menú. El resto del menú lo retira la 003.
- Un marcador con nota se sigue editando desde su hoja, como hoy.

### 4. La barra superior
- En el lector: volver · título · `#btn-buscar` (la lupa, **desactivado**, con el texto «Pronto»; lo activa la 007) ·
  `#btn-notas` · `#btn-aa`. No añadas más botones.
- Abajo queda el pie actual con `#progreso`. La regla la pone la 003.

### 5. El mecanismo de hojas
- Una sola forma de abrir y cerrar hojas: `abrirHoja(elemento)` y `cerrarHoja()`.
  - Con la pantalla horizontal y al menos 900 px de ancho: panel lateral derecho, con
    `body[data-hojas="lateral"]`.
  - Si no: desde abajo, con `body[data-hojas="abajo"]`.
- Úsalo en el panel Aa y en las hojas de notas existentes. Una sola hoja abierta a la vez. Esc la cierra en el PC.

### 6. El exterior: un fichero con pestañas
- Bajo la barra superior de la biblioteca: `nav#pestanas[role=tablist]`, con `button[role=tab]` para **LIBROS** y
  **NOTAS**.
  - REGISTRO **no aparece** todavía.
  - NOTAS lleva a una vista vacía provisional (`#vista-notas`, «Pronto»), que llenará la 010.
- La pestaña elegida se recuerda en el dispositivo. Al volver de un libro se regresa a la última.
- En la barra superior, **el sello de Drive** (`button#sello-drive[data-estado="al-dia|sincronizando|sin-conexion|revisar"]`)
  reemplaza al botón «Drive» y abre el panel de Drive. Su estado sale del ciclo de sincronización y de los avisos de la
  004. «Añadir libro» queda como `+`, con `aria-label="Añadir libro"`.

### 7. Atajos en el PC
← → AvPág RePág pasan página · Ctrl+F lupa (cuando exista) · N notas · Esc cierra la hoja. Solo actúan si no se está
escribiendo en un campo.

### 8. Estilo
Funcional, en el bloque PROVISIONAL. El dibujo de la esquina doblada, las pestañas de cartón y el sello los hace la
sesión de diseño. Deja el marcado limpio y documentado en el informe.

## Criterios de aceptación
- [x] Se lee sin barras en la tablet, el PC y el teléfono. El toque en el centro las muestra y se ocultan solas.
- [x] Los toques en los bordes pasan página. Tocar un subrayado abre su globo y no pasa página.
- [x] Tocar la esquina crea y quita el marcador, y la esquina doblada se ve al volver a esa página.
- [x] Las hojas salen a la derecha con la pantalla horizontal y ancha, y desde abajo en vertical. Solo una a la vez.
- [x] La biblioteca muestra las pestañas LIBROS y NOTAS, y el sello de Drive refleja el estado y abre el panel.
- [x] Los atajos de teclado funcionan en el PC y no interfieren al escribir una nota.
- [x] Las pruebas que usaban la pestaña «MI» o «Marcar esta página» se actualizan sin perder lo que comprobaban.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias: la zona según la posición del toque y la dirección del libro; la elección entre panel lateral y hoja de
  abajo; el estado del sello a partir del resultado del ciclo.
- E2E (`e2e/navegacion.spec.ts`):
  1. Abrir un libro: no hay barras.
  2. Tocar el centro: aparecen.
  3. Tocar el borde derecho: pasa de página y se ocultan.
  4. Tocar la esquina: se crea el marcador. Pasar página y volver: la esquina sigue doblada. Desdoblarla.
  5. Tocar un subrayado en el borde: abre el globo y no pasa página.
  6. Con 1280 × 800, el panel Aa sale a la derecha. Con 390 × 844, desde abajo.
  7. En la biblioteca, cambiar a NOTAS y volver. Comprobar el sello con la sincronización simulada.
  8. Esc cierra una hoja.

## Fuera de alcance
- El cajón del libro (003), la lupa (007) y la biblioteca con la ficha (008).
- El contenido de la pestaña NOTAS (010) y el REGISTRO.
- Hojear.
- El aspecto final de cualquier elemento.

## Notas
- Si capturar los toques dentro del iframe de foliate choca con la selección en Android, explícalo en el informe con lo
  que probaste. Antes de improvisar otra interacción, deja la más simple que funcione.

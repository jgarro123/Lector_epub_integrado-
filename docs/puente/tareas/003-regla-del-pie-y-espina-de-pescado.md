# 003 · Regla del pie y espina de pescado

Estado: pendiente
Rama: codex/003-regla-del-pie-y-espina-de-pescado
Integrar: sí
Publicar: no (Juan decide; seguramente junto con el diseño de la espina)

## Objetivo
Ver y recorrer todo lo marcado en un libro. Abajo, una **regla** muestra de un vistazo dónde están
los subrayados y las notas. Al tocarla se abre la **espina**: todas las marcas del libro agrupadas
por capítulo, y tocar una lleva a ese pasaje con su nota abierta. Es el paso 2 del «camino B» (§8.3).

## Contexto
- Especificación: §2.2.1 («Mapa de notas en espina de pescado» y «La regla del pie»), §8.3 (orden B).
- Requisito clave del usuario: la espina incluye **todos los subrayados, también los que no tienen nota**.
- Datos que ya existen: `ancla.fraccion` (0–1) en cada nota con ancla, `tipo`, `color`, `estilo`, `creadoEn`, `capitulo` (en las de capítulo).
- Tu trabajo de la 002 y la v0.3.4: notas al margen, de capítulo, cuaderno, marcadores de página, varias notas por pasaje.
- Reparto: tú haces los datos, la navegación y una vista **funcional** (lista agrupada por capítulo). La sesión de
  diseño la convierte después en la espina de pescado visual sobre tu marcado. No dibujes la espina tú.

## Qué hacer

### 1. Núcleo: `app/src/core/mapa.ts` (puro, sin pantalla)
- `construirMapa(notas, capitulos)` → lista de capítulos (`{etiqueta, desde, hasta}` en fracciones) y, dentro de cada uno,
  sus marcas ordenadas por fracción: `{notaId, tipo, fraccion, color?, cita?, extracto?, tieneNota}`.
  - Entran: subrayados (con o sin nota), notas al margen, notas de capítulo (al inicio de su capítulo) y marcadores de página.
  - No entran: borradas, entradas del cuaderno (no tienen posición) y notas de otro libro.
  - `extracto`: las primeras ~80 letras del contenido, sin Markdown. `cita`: recortada a ~120 letras.
  - Una marca cae en el capítulo cuyo rango contiene su fracción; si no hay capítulos, todo va en uno sin título.
- `marcasDeRegla(mapa)` → lo mínimo para dibujar la regla: `{fraccion, tipo, tieneNota, color?}`.

### 2. Lector: capítulos con su fracción
- Expón en `lector.ts` algo como `capitulos(): {etiqueta, fraccion, href}[]` a partir del índice del libro (`book.toc`)
  y las fracciones de sección de foliate (`#sectionProgress`; mira si hay un método público como `getSectionFractions()`
  en `node_modules/foliate-js/view.js`). Si no hay forma limpia, dilo en el informe con lo que encontraste.
- `irA(nota)`: lleva a la posición de la nota. Respuesta a tu pregunta de la 002: **sí**, para las notas de capítulo
  (CFI sin rango) navega con `goTo(vista.resolveCFI(cfi).index)` y conserva el CFI guardado tal cual. Para el resto, `goTo(cfi)`.

### 3. La regla del pie
- En el pie, junto a `#progreso` (o en su lugar si el diseño actual lo permite sin romper nada): `div#regla-lectura` con
  `role="button"` y `aria-label="Ver todas tus marcas"`.
  - Marcas cada 10 %: `span.regla-decena` ×9.
  - Cada marca del libro: `span.regla-marca[data-tipo][data-con-nota]` con `style="--fraccion: 0.42; --color: …"`.
  - La posición actual: `span.regla-actual` con `--fraccion`, actualizada en cada `relocate`.
- Se repinta al crear, editar o borrar una nota. Tocarla abre la espina. Oculta en la biblioteca.

### 4. La espina (vista funcional)
- `section#hoja-espina.hoja` con `#titulo-espina` (título del libro y número de marcas), `#btn-cerrar-espina` y `div#espina`.
- Dentro: `section.vertebra[data-capitulo]` > `h3` (etiqueta del capítulo) + `ol` > `li.espina-marca[data-nota-id][data-tipo][data-con-nota]`
  > `button.ficha-espina` con la cita (o el extracto si no hay cita), el color en `--color` y, si tiene nota, su extracto en `.ficha-extracto`.
- Capítulos sin marcas: se muestran plegados con su título, para orientarse (`.vertebra.vacia`).
- Libro sin marcas: un mensaje en `#espina-vacia` («Aún no has marcado nada en este libro»).
- Tocar una ficha: cierra la espina, `irA(nota)` y abre su globo (o su hoja si es de capítulo). Guarda antes cualquier nota pendiente.
- Saltar con la espina cuenta como leer en ese punto: es el usuario quien elige ir ahí (no es «hojear», §8.3).

### 5. Estilo
- Funcional y mínimo con las variables del tema, en el bloque PROVISIONAL de `styles.css`. Nada de espina dibujada.

## Criterios de aceptación
- [ ] La regla muestra una marca por subrayado o nota (incluidos los subrayados sin nota) y la posición actual, y se actualiza al subrayar y al pasar de página.
- [ ] La espina agrupa por capítulo, en orden de lectura, con todas las marcas (no las del cuaderno ni las borradas).
- [ ] Tocar una ficha lleva al pasaje y abre su nota; para una nota de capítulo, abre su hoja en ese capítulo.
- [ ] Funciona en el modo compacto (celular en horizontal) sin tapar el libro de forma permanente.
- [ ] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias (`core/mapa.test.ts`): agrupación por capítulo y orden, qué entra y qué no, subrayados sin nota incluidos,
  libro sin capítulos, recortes de cita y extracto, `marcasDeRegla`.
- E2E (`e2e/espina.spec.ts`): subrayar en el capítulo 1 y en el capítulo 2 (uno con nota y otro sin nota), ver 2 marcas en la regla,
  abrir la espina, ver las dos vértebras con sus fichas, tocar la del capítulo 2 y comprobar que el libro va allí y abre su nota.

## Fuera de alcance
- El dibujo de la espina de pescado y la animación (los hace diseño sobre tu marcado).
- El cajón (tarea siguiente), etiquetas y enlaces (aplazados), «hojear» (espera el visto bueno del prototipo).

## Notas
- Apunta en el informe el marcado final exacto: la sesión de diseño lo vestirá a partir de ahí.
- Si la regla no cabe bien junto a `#progreso` en el pie actual (que simplificaste en la v0.3.4), propón dónde va en el informe y deja la opción más simple funcionando.

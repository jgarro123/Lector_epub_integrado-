# 002 · Escalas de nota (entrega 2.2a): al margen, de capítulo y cuaderno del libro

Estado: revisada (Claude leyó el informe el 2026-12-15; código sin revisar en detalle)
Rama: codex/002-escalas-de-nota
Integrar: sí
Publicar: no (Juan decide; probablemente junto con el diseño, como v0.4.0)

## Objetivo
Completar las escalas de nota de la v1 (§2.2): además del subrayado, poder dejar una nota en un
punto sin subrayar, una nota sobre el capítulo y entradas en el cuaderno del libro. Todo en local,
con guardado automático, igual que las notas de la 2.1.

## Contexto
- Especificación: §2.2, §2.5 (modelo), §8.3 (Fase 2; orden «camino B»: 2.2a → regla y espina → cajón; etiquetas y enlaces fuera).
- Código de la 2.1, que hay que extender (no rehacer): `app/src/core/notas.ts` (modelo y reglas),
  `app/src/notas.ts` (servicio), `app/src/pantalla-notas.ts` (barra y globo, guardado automático),
  `app/src/lector.ts` (selección, marcas con foliate `draw-annotation`), `app/e2e/notas.spec.ts` (ayudas para iframes).
- Reglas del modelo que no cambian: `creadoEn` inmutable, versión que sube, borrado lógico, `schemaVersion`.
- Guardado automático (§8.3, 2.1 punto 3): sin botones de guardar; 600 ms tras la última tecla, al cerrar, al pasar página y al salir.

## Qué hacer

### 1. Núcleo (`core/notas.ts`)
- `crearNotaMargen({libroId, dispositivoId, ancla, ahora})`: tipo `nota_margen`, con ancla, sin color ni estilo, contenido "".
- `crearNotaCapitulo({libroId, dispositivoId, ancla, capitulo, ahora})`: tipo `nota_capitulo`. Añade al modelo el campo
  opcional `capitulo?: string` (título del capítulo según el índice) y documéntalo en §2.5 de la especificación.
- `crearEntradaCuaderno({libroId, dispositivoId, ahora})`: tipo `nota_libro`, sin ancla.
- `notasDelLibro` ya ordena por fracción; las del cuaderno (sin ancla) deben quedar fuera del orden del texto:
  añade `cuadernoDelLibro(notas, libroId)` (vivas, tipo `nota_libro`, de la más nueva a la más vieja).

### 2. Nota al margen
- Nuevo botón en la barra de selección: `button#btn-margen-seleccion` («Al margen»), junto a «Nota».
- Crea la nota con el ancla de la selección y abre el globo con el editor y el foco (como «Nota»).
- En el libro se dibuja como una **señal pequeña al inicio de la selección**, no como resaltado: una función de
  dibujo propia para foliate (recibe `rects`, devuelve un elemento SVG; mira `Overlayer.underline` en
  `node_modules/foliate-js/overlayer.js`). Un círculo o una marca de unos 6 px en el margen izquierdo de la primera
  línea, con `currentColor`/tinta. La forma final la decide el diseño; deja la función aislada y con nombre claro.
- Tocar la señal abre su globo (igual que un subrayado). En el globo no se muestran colores ni estilos para este tipo.

### 3. Varias notas en el mismo pasaje (aviso de Codex en CLAUDE.md)
- Hoy `PantallaNotas` guarda las notas en un `Map` por CFI: si dos notas comparten pasaje, solo se ve una.
- Cambia el índice a **por id**, y al tocar una marca busca **todas** las notas vivas con ese CFI.
- Si hay más de una, el globo muestra la primera y un control para pasar a las demás:
  `#globo-nota[data-varias]` con `button#btn-nota-siguiente` y un contador `#globo-contador` («1 de 2»).
- Foliate dibuja una marca por CFI: si comparten CFI, se dibuja la del subrayado (el que tiene color).

### 4. Nota de capítulo
- Botón en la barra del lector: `button#btn-nota-capitulo` («Capítulo»). Oculto en la biblioteca, como `#btn-aa`.
- Abre una hoja `section#hoja-capitulo.hoja` con el título del capítulo actual y su nota. **Una nota por capítulo**:
  si ya existe, se abre; si no, se crea vacía al escribir la primera letra (no antes, para no llenar de notas vacías).
- El ancla es el inicio del capítulo: `vista.getCFI(index)` sin rango, con la fracción actual y `capitulo` = etiqueta del índice.
  Expón lo que haga falta en `lector.ts` (por ejemplo, `capituloActual(): {cfi, fraccion, etiqueta}`).
- Guardado automático y borrado con segundo toque, como en el globo.

### 5. Cuaderno del libro
- Botón en la barra del lector: `button#btn-cuaderno` («Cuaderno»). Oculto en la biblioteca.
- Hoja `section#hoja-cuaderno.hoja`: lista de entradas (`ul#lista-cuaderno > li.entrada-cuaderno`), la más nueva arriba,
  con su fecha; botón `#btn-nueva-entrada`. Cada entrada se edita en sitio (textarea) con guardado automático.
  Una entrada vaciada y cerrada se borra (borrado lógico), a diferencia del subrayado, que se queda.
- Formato sencillo con `markdownAHtml` al mostrarla, como las notas.

### 6. Marcado y estilo
- Ids y clases de arriba, tal cual (el diseño y las e2e dependen de ellos). Estilo funcional mínimo con las variables
  del tema, marcado como PROVISIONAL al final de `styles.css`. Apunta el marcado nuevo en el informe.

## Criterios de aceptación
- [x] Nota al margen: se crea desde la selección, se ve como señal (no resaltado), se toca y se edita; sobrevive a recargar.
- [x] Dos notas en el mismo CFI: ambas accesibles desde el globo, cada una con su autor.
- [x] Nota de capítulo: una por capítulo; abrirla dos veces no crea dos; no se crea si no se escribe nada.
- [x] Cuaderno: crear, editar, borrar entradas; orden de la más nueva a la más vieja; sobrevive a recargar.
- [x] Guardado automático en las tres (cerrar al instante también guarda).
- [x] Ninguna de estas hojas aparece en la biblioteca.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias (`core/notas.test.ts`, `notas.test.ts`): los tres creadores (tipo, ancla, `creadoEn` = `actualizadoEn`, versión 1),
  `cuadernoDelLibro` (orden y sin borradas), una nota de capítulo por capítulo en el servicio.
- E2E (`e2e/notas.spec.ts` o un `e2e/escalas.spec.ts` nuevo): una prueba por escala más la de dos notas en el mismo pasaje.

## Fuera de alcance
- Regla del pie, espina de pescado y cajón (siguientes tareas).
- Etiquetas y enlaces (aplazados).
- Diseño final (lo hará la sesión de diseño con tu marcado).

## Notas
- Si `getCFI(index)` sin rango no te da un CFI que foliate resuelva para volver al capítulo, avisa en el informe
  con lo que encontraste: no inventes un formato.

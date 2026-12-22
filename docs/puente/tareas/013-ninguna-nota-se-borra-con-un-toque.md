# 013 · Ninguna nota se borra con un toque

Estado: hecha (por Claude, no por Codex, por decisión de Juan del 2026-12-21)
Rama: `main`
Integrar: no
Publicar: no
Orden: antes de la 012. No comparten archivos principales, pero hazlas una por una.

## Objetivo
Que Juan no pierda una nota por un toque accidental. Es la propuesta 1 de `docs/ux/auditoria-experiencia.md`, y Juan
pidió empezar por ella el 2026-12-21. Al terminar:
- la esquina nunca borra un marcador que tenga una nota escrita;
- todo borrado de una nota se puede deshacer durante unos segundos.

## Contexto
- **El fallo, reproducido en `04c838e`:** con una página marcada y una nota escrita en su marcador, un toque en
  `#esquina-pagina` deja el marcador con `borrado: true`, sin preguntar ni poder deshacer. Está en
  `PantallaNotas.marcarPagina`, que llama a `quitarNota(existente.id)`.
- La esencia de la app: ninguna nota se pierde. **Un subrayado solo también es una nota completa.**
- Hoy se borra desde cinco sitios:
  1. la esquina (`marcarPagina`);
  2. `#btn-borrar-nota` (`borrarAbierta`), también para marcadores;
  3. `#btn-borrar-capitulo` (`HojasNotas`);
  4. una entrada del cuaderno vaciada y cerrada (`terminarEntrada`);
  5. la misma entrada vaciada, si se cierra el cuaderno entero o se cambia de entrada.
- El borrado es lógico (`borrarNota` sube la versión), así que la nota sigue guardada y se puede recuperar.
- `guardar()` no escribe el texto vacío de una entrada del cuaderno. Por eso la nota borrada conserva su último texto
  guardado, que es el que debe volver.

## Qué hacer

### 1. Recuperar una nota
- En `core/notas.ts`, `restaurarNota(nota, ahora)`, pura: `borrado: false`, `actualizadoEn` nuevo y `version + 1`.
  **No cambia** el contenido, el autor, `creadoEn`, `dispositivoId` ni `id`. No uses `editarNota`, porque convertiría
  una nota de Claude en una de Juan.
- En `notas.ts`, `recuperarNota(id)`: lee la nota **guardada en ese momento** y la restaura a partir de su versión
  actual. Si ya no está borrada, la devuelve sin cambios. No guardes una copia vieja encima: el borrado pudo
  sincronizarse entre medias, y la restauración tiene que ganarle por versión.

### 2. La esquina
Al tocar `#esquina-pagina` en una página marcada:
- marcador **sin texto**: se quita, y aparece el aviso de deshacer;
- marcador **con texto**: se abre su nota en el globo y no se borra nada. Para quitarlo está «Quitar marcador», dentro
  del globo;
- si el globo de ese marcador ya está abierto, el toque lo cierra, guardando lo escrito.

Decide con la versión **guardada después de `cerrarEditores()`**, no con la que había antes: Juan puede haber escrito y
tocado la esquina antes de que pasen los 600 ms del guardado. Un texto formado solo por espacios cuenta como vacío.

El título y el nombre accesible de la esquina dicen lo que hará: «Marcar página», «Quitar marcador» o «Ver la nota del
marcador».

### 3. El aviso de deshacer
- Un solo elemento para toda la lectura, `#aviso-deshacer`, con el texto en una región `role="status"` y un
  `button#btn-deshacer` («Deshacer»).
- Textos según lo borrado: «Marcador quitado», «Subrayado borrado» (sin texto), «Nota borrada» (con texto, al margen
  y de capítulo) y «Entrada borrada» (cuaderno).
- Aparece en los cinco sitios del contexto, **después** de que el borrado quede guardado.
- Dura 8 segundos. El reloj se detiene mientras el botón tiene el foco del teclado.
- Un borrado nuevo reemplaza el aviso anterior. Pasar página no lo quita. Salir del libro, sí.
- Una entrada nueva del cuaderno que nunca tuvo texto se descarta sin aviso, porque no se perdió nada.
- «Deshacer» usa la misma cola `enOrden` que las demás operaciones. Si falla, se ve `#error-notas` y el aviso sigue ahí
  para volver a intentarlo.
- Al deshacer, la nota vuelve a verse donde corresponda sin recargar: el subrayado y su color, el punto del margen, la
  esquina doblada, la ficha del cajón y su marca en la regla, y la entrada en el cuaderno si está abierto. **No mueve la
  página ni abre nada.**
- No debe tapar `#btn-volver-salto`, `#btn-anotar-marcador` ni la barra de selección. Al aparecer, oculta
  `#btn-anotar-marcador`.

### 4. Quitar la confirmación de dos toques
- `#btn-borrar-nota` y `#btn-borrar-capitulo` borran con un toque, porque ahora se puede deshacer.
- Elimina `confirmarBorrado` si queda sin uso.
- **No toques** «Quitar» en la biblioteca: borra el archivo del libro y conserva su confirmación.

### 5. Estilo
Funcional y mínimo, con las variables del tema, en el bloque PROVISIONAL. El botón mide al menos 48 px de alto en táctil
(`--toque` vale 44 y no alcanza). Anota en el informe los ids nuevos para la sesión de diseño.

## Criterios de aceptación
- [ ] Un toque en la esquina nunca borra un marcador con texto, tampoco si el texto se acaba de escribir.
- [ ] Un marcador vacío se quita con un toque y se recupera con «Deshacer», con su `id` y su `creadoEn` originales.
- [ ] Los cinco sitios de borrado muestran el aviso, y «Deshacer» devuelve texto, color, estilo y posición.
- [ ] Deshacer funciona aunque el borrado ya se haya enviado a Drive, y la nota recuperada gana en el otro dispositivo.
- [ ] Una nota de Claude recuperada sigue siendo de Claude.
- [ ] A 390 × 844, 844 × 390 y 1133 × 744, el aviso no se solapa con «Volver a donde ibas».
- [ ] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias:
  - `restaurarNota`: qué cambia y qué se conserva, con una nota propia y otra de Claude;
  - `recuperarNota`: parte de la versión guardada, y no hace nada si la nota está viva;
  - en la sincronización: borrar, enviar, recuperar y combinar con el otro dispositivo deja la nota viva y sin
    conflicto.
- E2E:
  1. Marcar, escribir una nota y tocar la esquina: la nota sigue viva y se abre. Repetir tocando la esquina justo después
     de escribir.
  2. Quitar un marcador vacío y deshacer: la esquina vuelve a doblarse.
  3. Borrar un subrayado con nota y deshacer: vuelven la marca, el color y el texto, también tras recargar.
  4. Lo mismo con la nota de capítulo y con una entrada del cuaderno.
  5. Dos borrados seguidos: «Deshacer» recupera el último.
  6. El aviso desaparece a los 8 segundos (con el reloj simulado) y al salir del libro.
- Hay pruebas que describen el comportamiento anterior: los dos toques en `notas.spec.ts` y el segundo toque de la esquina
  en `navegacion.spec.ts`. **Actualízalas** al comportamiento nuevo, sin borrarlas ni debilitarlas, y enuméralas en el
  informe.

## Fuera de alcance
- Las demás propuestas de la auditoría.
- Una papelera o una lista de notas borradas.
- Deshacer cambios de texto, de color o de los ajustes de lectura.
- El acabado visual, que es de la sesión de diseño.

## Notas
- `docs/ux/` es de otra sesión y está sin commit: **no lo incluyas** en tus commits ni lo modifiques.
- Esta tarea también está sin commit. Inclúyela en el tuyo.
- Añade archivos al commit por su nombre, no con `git add -A`.
- Deja la rama sin fusionar y sin empujar. Claude la revisa primero.

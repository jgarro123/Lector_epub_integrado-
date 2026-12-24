# Espina de pescado y notas a mano de los cuadernos

Pedido por Juan el 2026-12-23. Completa `docs/cuadernos-enlazados.md`. Toca las dos apps.

**La idea:** la vista general de la espina dice *dónde* hay notas; el nivel de capítulo muestra *qué* dicen.

## 1. Vista general: símbolos en lugar de recortes (MI lector)

- Lo escrito a mano deja de verse como recorte. En su lugar va un símbolo pequeño, distinto para **nota suelta**, **nota de capítulo** y **nota del libro**.
- Una entrada escrita a mano en un cuaderno desde un pasaje pone su símbolo en ese pasaje. Hoy parece un subrayado cualquiera: `enCuaderno` queda vacío y `aMano` mira solo la hoja suelta del pasaje.
- Las notas **tecleadas** siguen mostrando su texto. Con texto y letra a mano: el texto y el símbolo.
- La cabeza («Cuaderno del libro») cambia también el recorte por el símbolo, junto a la fecha.
- El símbolo no puede depender solo del color, y lleva nombre accesible («Nota del libro, escrita a mano»). No pone cifras: la app no mide a Juan.
- Tocarlo hace lo mismo que hoy la fichita. El área que se toca es cómoda aunque el dibujo sea pequeño.
- El dibujo de los tres símbolos es de la sesión de diseño: `docs/espina-simbolos/`, ya integrado en `simbolos-espina.ts`.
- Si un pasaje está escrito en varios sitios, cada símbolo abre la nota enseñando el suyo.

## 2. Nivel de capítulo: el trozo de cuaderno de cada nota (MI lector)

Las fichas a mano de hoy gustan: **se quedan como están**, con el desvanecido donde la letra sigue. Lo nuevo es que las entradas de los cuadernos, del libro y del capítulo, tengan una ficha igual, con *su* parte de la hoja y no la hoja entera.

**Dónde empieza y termina cada una.** No se adivina mirando la tinta: ya se sabe dónde está la etiqueta de cada enlace (`paginas[].enlaces`, en fracciones de la imagen).

- El tramo empieza debajo de la etiqueta de la entrada y termina donde empieza la etiqueta siguiente, en orden de lectura, sea o no del mismo capítulo.
- Si no hay otra en esa página, sigue hasta el final y continúa en las páginas siguientes hasta la próxima etiqueta. La ficha enseña el comienzo. «Leer» y la ficha desplegada enseñan el tramo completo.
- **Una raya que Juan trace a mano nunca cambia los límites.** Mover la etiqueta sí los mueve.
- Con copias del mismo enlace, la entrada empieza en la primera; todas cuentan como límite.
- Todo esto vale para las etiquetas con cita. Un enlace en forma de cuadrito no es límite: §5.1.
- Dentro del tramo se usa el recorte actual (`zonaConTinta`, `recortarHoja`). Sin tinta en el tramo, la ficha no inventa nada: queda la cita.
- La clave de lo ya recortado incluye los límites: mover una etiqueta vecina cambia el recorte.
- Sirve para lo ya escrito, porque esas etiquetas ya existen.
- La nota del capítulo y el cuaderno del libro enseñan lo que hay antes de la primera etiqueta.
- Dos etiquetas una al lado de la otra comparten lo de abajo: no hay cómo saber de cuál es.
- Una entrada cuyo subrayado se borró tiene ficha propia en su lugar del libro.

## 3. Escribir en el cuaderno sin partir de un pasaje (las dos)

Hoy esa escritura no tiene lugar en el libro ni límite: se confundiría con la nota anterior.

- Empezar una **nota nueva** a mano desde el cuaderno crea una entrada con el lugar del libro donde va Juan, y pide su enlace como las demás. El texto de la etiqueta es la fecha y el capítulo, en vez de una cita.
- **Abrir el cuaderno solo para mirar o seguir una nota no crea nada.** Hacen falta dos acciones que se distingan bien.
- Si no llegó a escribir nada, no debe quedar una entrada vacía a la vista.
- La entrada no tiene pasaje: no inventar un subrayado. Comprobar que la versión publicada lee este registro sin fallar ni perderlo.
- Lo escrito antes sin enlace no recibe lugar ni marca: no se inventa.

**Cómo quedó en MI lector (2026-12-23):**
- **La entrada se enlaza a sí misma** (`enlaces: [su propio id]`) y su `ancla` lleva la cita vacía. La 0.10.0 solo respeta una entrada en blanco si tiene algún enlace: sin él, abrirla con «Editar» y cerrarla la borraría en todos los dispositivos.
- Los botones son «Nota nueva a mano», que crea la entrada, y «Abrir el cuaderno a mano», que no crea nada. El segundo solo sale cuando ya hay algo escrito.
- El lugar, en el cuaderno del libro, es la página por donde va la lectura, aunque se esté consultando otra. En el de un capítulo, la página que se ve.
- La entrada se guarda antes de abrir Las notas, y no se ve hasta que su etiqueta aparece en la hoja.
- **Etiqueta sin nada debajo:** hoy, si se vuelve sin escribir, queda puesta y la entrada se ve como «Escrita a mano». Lo resuelve §3.1.
- Sin `enlaces` en Las notas, «Nota nueva a mano» abre el cuaderno como antes, sin lugar.

### 3.1 Retirar la etiqueta que se quedó vacía (sin construir; falta que Juan lo apruebe)

Acordado entre las dos apps el 2026-12-23. Quita algo del cuaderno, así que primero lo decide Juan, en el chat de Las notas.

- **MI lector** añade a `ABRIR_NOTA` el dato opcional `enlaceNuevo` (booleano, `true`), solo en «Nota nueva a mano» y solo la primera vez que pide ese enlace. Nunca en un enlace con cita: volver sin escribir puede ser a propósito.
- **Las notas** lo anuncia con `enlace-nuevo` en `funciones`. El contrato sigue siendo 1. Una versión anterior ignora el dato y deja la etiqueta.
- Al volver a MI lector, Las notas retira la etiqueta solo si se cumplen todas:
  1. la puso esa misma visita, pedida con `enlaceNuevo`;
  2. desde que se puso no se escribió, pegó ni cambió nada en el cuaderno;
  3. nadie la movió ni la editó.
- **Ante la duda, se queda.** También si Android cerró la app entre medias.
- Si para ella se estrenó una hoja al final, la hoja se queda en blanco: borrar hojas es otra decisión.
- La entrada de MI lector sigue guardada y no se ve, como cualquiera sin etiqueta. No se borra sola.

## 4. Pasar de capítulo dentro de la espina (MI lector)

- En el nivel de capítulo, botones **anterior** y **siguiente** siempre en el mismo sitio, para tocar varias veces seguidas. En el PC, también con el teclado.
- Recorre todos los capítulos en orden, también los que no tienen notas. En los extremos, el botón se desactiva sin moverse.
- Conserva «Espina» o «Leer», cierra la ficha desplegada y empieza el capítulo por el principio.
- Tocar rápido no puede mostrar la medición de un capítulo que ya se pasó.
- «Atrás» vuelve a todo el libro, no recorre los capítulos vistos. No mueve el avance de lectura.
- Sin gesto de deslizar: ya mueve el dibujo.

## 5. La cita completa en el cuaderno (Las notas, y un ajuste en MI lector)

- La etiqueta muestra la cita **entera**, en cursiva y más pequeña que hoy, en los cuadernos del libro y del capítulo. Hoy se corta a dos renglones.
- Encima de cada etiqueta nueva, una **raya recta y fina** de lado a lado que separa de la nota anterior. Pertenece a la etiqueta y se mueve con ella. Es una ayuda para la vista: el límite es la posición de la etiqueta.
- La raya no cambia el sentido de `arriba` y `alto` en la consulta de enlaces: siguen siendo los de la etiqueta.
- **Las etiquetas ya puestas no cambian de tamaño:** al crecer taparían lo escrito debajo.
- Si la cita no cabe con sitio para escribir, va a la hoja en blanco siguiente, como hoy.
- Se ve igual en la pantalla, en el PDF, en el SVG y en la imagen que lee MI lector.
- El límite de `enlaceTexto` sube de 300 a 2000 caracteres. Las notas lo anuncia con `cita-completa` en `funciones`; sin eso, MI lector sigue enviando 300. El contrato sigue siendo 1.

### 5.1 Dos formatos de enlace: cita y cuadrito (las dos)

Aprobado por Juan el 2026-12-24, en el chat de Las notas. El contrato sigue siendo 1.

Un enlace se puede ver como **cita** (la etiqueta de siempre, ahora con fondo blanco, más pequeña y con la letra del libro) o como **cuadrito**: una flecha sin cita, que Juan pone en cualquier parte de la hoja, por ejemplo sobre un punto de una imagen. Los nuevos llegan siempre como cita. El cambio se hace en Las notas y es reversible.

**La letra**
- `ABRIR_NOTA` lleva el dato opcional `enlaceLetra`, solo junto a `enlaceId` y `enlaceTexto`: el id de `catalogo-fuentes.ts` con que se lee en este dispositivo en ese momento.
- MI lector siempre lee con una de las 11, nunca con la del EPUB: si Las notas anuncia `letra-cita` en `funciones`, se manda siempre. Sin ese anuncio, nunca.
- Un id que Las notas no conozca no impide abrir la nota: usa su letra de siempre. Quien añada una letra al catálogo avisa a Las notas.

**El cuadrito**
- La consulta de enlaces añade la columna `forma`: `cita` o `cuadro`. Se anuncia con `enlace-cuadro`. Si falta la columna, o el valor es desconocido, es `cita`; nunca un motivo para rechazar el enlace, la hoja o el índice.
- **Un cuadrito no es límite.** Ni empieza ni termina el tramo de otra nota, ni la parte que va antes de la primera etiqueta.
- **Su ficha enseña la hoja alrededor de él**, centrada en el cuadrito y sin salirse de la página. No pasa de la cita anterior ni de la siguiente, salvo que esté encima de una de ellas. Es un solo recorte, también en «Leer» y en la ficha desplegada: no repite entera la nota donde está puesto.
- **Con copias del mismo enlace**, las hojas activas van antes que la papelera, y solo después cuenta la forma. El orden es el mismo en las dos apps, para la ficha y para la página que se considera suya: la primera `cita` en una hoja activa; si no hay, el primer cuadrito en una hoja activa; después la papelera, con el mismo orden. Un cuadrito activo gana a una cita que esté en una hoja borrada.
- La forma entra en la clave de lo recortado.
- Se guarda y viaja en el índice como un dato opcional del enlace, sin subir `schemaVersion`. La 0.11.0 lo ignora y lee el resto: allí el cuadrito corta como una cita, sin perder nada.
- **Al actualizar MI lector, la forma de lo ya leído falta** y la marca del cuaderno no ha cambiado, así que no se volvería a leer. La primera vez que Las notas anuncie `enlace-cuadro` hay que releer los enlaces ya guardados sin forma. Una sola vez: una página que Las notas ya no muestra no puede provocar relecturas sin fin.
- Lo escrito debajo de una cita que se convierte en cuadrito pasa a ser de la nota anterior, porque ya no hay límite. Volver a mostrar la cita lo devuelve a su sitio.

## 6. Pruebas que no pueden faltar

- Dos y tres entradas en una página; una que sigue en la siguiente; etiquetas de capítulos distintos mezcladas; copias; una etiqueta movida; una raya trazada a mano entre dos notas.
- Los tres símbolos, un pasaje con texto y letra, y una entrada solo a mano en cada cuaderno.
- Anterior y siguiente: extremos, toques rápidos, «Leer» y capítulo sin notas.
- Abrir el cuaderno para mirar no crea entradas. Una nota nueva sí, con su lugar.
- Las notas con y sin `cita-completa`; citas de 1, 300, 301 y 2000 caracteres.
- Índices de una versión anterior, sin enlaces en las páginas.
- Un cuadrito entre dos notas, antes de la primera etiqueta y encima de una cita; una copia cita y otra cuadrito, en ese orden y en el contrario; cambiar la forma cambia el recorte.
- Sin columna `forma` y con un valor desconocido. Un índice de la 0.11.0 y uno nuevo. Hojas guardadas sin forma que se releen una sola vez.
- `enlaceLetra` solo con `letra-cita`, y la letra que se está usando en ese momento.

# Cuadernos con enlaces al libro

> Pedido por Juan el 2026-12-23. El detalle técnico quedó a criterio de Claude. Lo marcado **[propuesta]** puede cambiar sin rehacer lo demás.

## 1. Qué es

Al subrayar y tomar una nota, Juan elige dónde vive esa nota:

| Destino | Dónde queda | Enlace |
|---|---|---|
| **Suelta** | En el subrayado, como hoy | No hace falta: ya está en el pasaje |
| **Cuaderno del capítulo** | Con las demás notas de ese capítulo | Un enlace al pasaje exacto |
| **Cuaderno del libro** | En el cuaderno general | Un enlace al pasaje exacto |

Un cuaderno puede juntar muchas notas y cada una lleva a su parte del libro. **El enlace funciona en los dos sentidos:** del cuaderno al pasaje y del pasaje a su nota en el cuaderno. Vale para lo tecleado en MI lector y para lo escrito a mano en Las notas.

**Ejemplo.** Juan subraya «adarga antigua», toca «Nota» y elige «Cuaderno del capítulo». Escribe. En el cuaderno queda su nota con «↗ adarga antigua». Un mes después toca ese enlace y el libro se abre en ese pasaje. Si toca el subrayado, ve la nota y puede ir al cuaderno.

## 2. Reglas

1. **«Suelta» es el valor inicial de cada libro;** después se propone el último destino usado en ese libro, siempre a la vista. Cambiarlo cuesta un toque, en la misma ventana de la nota. No se añade una pantalla.
2. **Cambiar de destino no pierde texto.** Se guarda en el sitio nuevo y se quita del anterior en una sola operación: ni se pierde ni queda repetido. Si allí ya había texto, no se muda nada: solo se pasa a ver ese sitio.
3. **Una nota con tinta no se muda.** Su hoja es un cuaderno propio en Las notas. Al elegir un cuaderno se añade allí la entrada con el enlace, y la hoja sigue en el pasaje.
4. **Seguir un enlace es un salto:** no cuenta como lectura, no mueve el avance y deja «Volver», como la lupa.
5. **Borrar el subrayado no borra la entrada,** y su enlace sigue llevando al lugar. Borrar la entrada no borra el subrayado. Los dos ofrecen «Deshacer».
6. Un pasaje tiene como máximo una entrada en cada cuaderno. Volver a elegirlo abre la que ya existe.
7. Las entradas de hoy, sin enlace, siguen igual y conviven con las nuevas.

## 3. Cómo se guarda en MI lector

Una entrada enlazada es una nota `nota_libro`, como las del cuaderno de hoy, con:

| Campo | Valor |
|---|---|
| `enlaces` | `[id de la nota del pasaje]`. El campo ya existe y se sincroniza |
| `ancla` | Copia de la del pasaje, para que el enlace siga vivo si se borra el subrayado |
| `capituloCfi` (nuevo, opcional) | El CFI de inicio del capítulo. Si falta, la entrada es del cuaderno del libro |
| `capitulo` | El título del capítulo |

- **El enlace se guarda en un solo lado, la entrada.** Lo que hay al otro lado se calcula buscando qué entradas apuntan a esa nota. Dos copias podrían contradecirse al sincronizar.
- **No se añade ningún `tipo` ni se sube `schemaVersion`:** la app publicada rechaza el archivo entero si no los conoce. Un dispositivo sin actualizar mostrará las entradas de capítulo en el cuaderno del libro: fuera de sitio, pero sin perderlas. Debe probarse.
- `ancla` y `capituloCfi` se validan al leer de Drive solo si están, y sin rechazar lo que la 0.9.2 aceptaba.
- **La nota de capítulo que ya existe** (`nota_capitulo`, una por capítulo) no se convierte: sigue siendo el texto libre del capítulo, arriba, y las entradas van debajo.
- El capítulo es el del pasaje, no el que esté en pantalla. Un subrayado que cruza dos usa el del comienzo.
- **El id de la entrada es al azar, no se deduce del pasaje.** La sincronización rechaza dos notas con el mismo id creadas en dispositivos distintos. Si dos sin conexión crean cada uno la suya, se conservan las dos en el cuaderno y el pasaje enseña siempre la misma.
- **Volver a elegir un cuaderno recupera la entrada borrada,** con el mismo id y sin su texto anterior. Así sigue valiendo el enlace que ya estaba en la hoja de Las notas.
- `capituloCfi` no cambia nunca: pasar de un cuaderno a otro es crear otra entrada.
- En la 0.9.2, una entrada enlazada se ve además como una nota al margen en su pasaje. **Riesgo:** allí, abrir con «Editar» una entrada escrita solo a mano y cerrarla sin texto la borra. La hoja no se pierde. Conviene actualizar todos los dispositivos.
- Todo lo que pregunta por `nota_libro` debe seguir bien: cajón, mapa, espina, sorpresa, aviso de deshacer y el cuaderno a mano (`general-{libroId}`), que no es una entrada enlazada.

## 4. En la pantalla [propuesta]

**«Escribir a mano» es el centro de esta función** (Juan, 2026-12-23: «una buena experiencia bien óptima, bien bacana de escribir a mano […] en una nota suelta o en una nota general de todo el libro o en una nota del capítulo»). El camino completo:

1. Subraya y toca «Nota». La ventana muestra la cita, el sitio para teclear, los colores y, junto al lápiz, tres opciones: **«Suelta · Capítulo · Libro»**, con la actual marcada.
2. Toca otra si quiere. El botón dice siempre adónde va: «Escribir a mano», «Escribir a mano en el capítulo» o «Escribir a mano en el libro». Así no hay sorpresas y, si el destino ya es el bueno, basta un toque.
3. Se abre Las notas en el sitio exacto: la hoja del pasaje o, en un cuaderno, junto a un enlace nuevo con la cita, con espacio libre y el lápiz listo. No hay que buscar la página ni copiar nada.
4. «Volver al libro» regresa al mismo pasaje. La ventana muestra lo escrito y dónde quedó.

Lo demás:
- **La elección vale igual para teclear.** Es una sola, no una para el teclado y otra para el lápiz.
- **Si ya hay algo escrito a mano,** el botón dice «Seguir escribiendo a mano» y abre ese sitio. Si el pasaje tiene hoja suelta y entrada en un cuaderno, se ven las dos y se elige cuál abrir.
- **Subrayado con una entrada:** su ventana muestra el texto de la entrada, editable allí mismo, y «Ver en el cuaderno».
- **Entrada del cuaderno:** la cita corta, con el color del subrayado, es el enlace. Las del capítulo van por su orden en el libro; las del cuaderno del libro conservan su orden por fecha.
- Los colores siguen siempre a la vista (0.9.2) y nada queda tapado por el teclado.
- En el PC y el celular no hay lápiz: se elige el destino de lo tecleado y se ve lo escrito a mano.
- Los nombres visibles son «Cuaderno del capítulo» y «Cuaderno del libro»; «Capítulo» y «Libro» en las opciones cortas.

## 5. Escrito a mano, en Las notas

Los cuadernos ya existen: `milector-general-{libroId}` y `milector-capitulo-{clave}`. Lo nuevo es que dentro de sus hojas haya **enlaces**: una etiqueta con la cita que, al tocarla, vuelve al libro en ese pasaje.

**Sigue siendo el contrato 1.** MI lector deja de leer las hojas si `contrato` no es exactamente 1, así que subirlo dejaría ciegas a las versiones ya instaladas. Se añade de forma opcional, como la portada.

### 5.1 Saber si Las notas lo admite
`/notas` añade a los extras del cursor `funciones`, un texto con nombres separados por comas. Con `enlaces` presente, se puede usar lo de abajo. MI lector lo comprueba **antes** de abrir: una versión sin `enlaces` ignoraría los datos nuevos y abriría el cuaderno sin enlace.

- **Sin `enlaces`,** el lápiz de un cuaderno lo explica y ofrece teclear o usar «Suelta». No pide actualizar, porque la versión que lo admite puede no haber salido. Elegir «Capítulo» o «Libro» para teclear funciona igual.
- **Si `/notas` responde «ocupada»,** vale lo último que se supo. Si nunca se supo, se pide esperar un momento.

### 5.2 Ida: `ABRIR_NOTA`
Con `tipo` `general` o `capitulo`, dos datos opcionales más, que van juntos:

| Dato | Uso |
|---|---|
| `enlaceId` | El id de la **entrada** del cuaderno. Cumple `[a-z0-9-]{1,100}` |
| `enlaceTexto` | La cita, de 1 a 300 caracteres |

- Si el cuaderno ya tiene ese `enlaceId`, se abre en su página y se señala. No se crea otro ni se cambia su texto.
- Si no, se añade el enlace en un sitio libre, sin tapar nada escrito, y se deja lista esa parte para escribir. Dónde exactamente lo decide Las notas.
- **No es una sola escritura:** en Las notas el cuaderno y la hoja son archivos distintos. La garantía es que un corte no deja nada a medias y que repetir la petición no duplica. MI lector no da por puesto un enlace hasta verlo en la consulta de §5.4.
- Añadirlo se puede deshacer. Si Juan borra el enlace en Las notas, pedirlo otra vez lo crea de nuevo.
- Si está en la papelera, ofrece restaurar, como en `docs/nota-escrita.md` §4.2.

### 5.3 Vuelta: `VER_NOTA`
Tocar el enlace guarda y lanza `VER_NOTA` con los datos de siempre más `enlaceId`. MI lector busca esa entrada y salta a su `ancla`, también si se borró, porque el borrado conserva su lugar. Si no la conoce, abre el libro y lo explica. «Volver al libro» y el gesto de atrás llevan también el `enlaceId` con el que se abrió el cuaderno. El toque es con el dedo; el lápiz siempre escribe encima.

El enlace guarda su `libroId`. Si Juan lo copia a otro cuaderno, el `cuadernoId` puede no estar en el índice de MI lector (Las notas manda entonces el general de ese libro): se busca primero por `enlaceId` y después por `libroId`.

### 5.4 Leer los enlaces
Consulta nueva: `/notas/{cuadernoId}/enlaces`, con las columnas `enlaceId`, `paginaId`, `izquierda`, `arriba`, `ancho`, `alto` y `estado` (`activa` o `papelera`). Las medidas son fracciones de 0 a 1 de la imagen completa, con los márgenes de una página ampliada; lo que se sale se recorta, y un enlace que queda entero fuera no aparece. MI lector no lee `estado`: es el de su página, que ya conoce. «Ocupado» y la seguridad, igual que las demás.

Con eso MI lector pone una zona que se puede tocar sobre la imagen, y **el enlace también funciona en el PC y el celular**. Las zonas viajan en el índice `escritas/{dispositivoId}.json`, en un campo opcional de cada página.

- El dibujo del enlace forma parte de la imagen y de la `marca`: añadirlo, moverlo o quitarlo la cambia.
- Una página con un enlace cuenta como escrita, aunque no tenga trazos.
- **Puede haber copias con el mismo `enlaceId`.** Vienen todas, primero las de hojas activas y en orden de lectura. La página de una entrada es la primera; en la imagen se pueden tocar todas.
- Un cuaderno sin enlaces devuelve un cursor vacío, no un error.
- Con `enlaceId` no se envía `cita`: ya va en `enlaceTexto`.
- Un enlace que falta no significa que se borró: rige la regla de §4.4 de `docs/nota-escrita.md`.
- Una entrada escrita solo a mano no tiene texto, pero **no está vacía**: `estaVacia` debe contar que su enlace existe en la hoja.

## 6. Orden de trabajo

Lo tecleado y lo escrito a mano se construyen juntos, porque comparten la elección de destino.
- MI lector programa todo su lado contra una versión simulada de Las notas.
- Las notas programa §5 a la vez.
- Cada lado se puede publicar antes que el otro sin romper nada (§5.1), pero **la función no está completa para Juan hasta que estén los dos.**

**Estado (2026-12-23):** el lado de MI lector está programado en la rama `claude/cuadernos-enlazados`, contra Las notas simulada. Sin ejecutar las pruebas, sin compilar para Android y sin probar en la tablet.

## 7. Pruebas que no pueden faltar

- El recorrido a mano completo hacia cada uno de los tres destinos, con el texto del botón y el regreso.
- Los tres destinos, cambiar entre ellos y que ningún texto se pierda si falla el guardado.
- El enlace en los dos sentidos, sin mover el avance y con «Volver».
- Borrar un lado y el otro, y «Deshacer».
- Un pasaje que cruza capítulos y dos capítulos con el mismo título.
- Un archivo con entradas nuevas leído con las reglas de la 0.9.2.
- Las notas sin `funciones`, ocupada, con el enlace borrado y con el cuaderno en la papelera.

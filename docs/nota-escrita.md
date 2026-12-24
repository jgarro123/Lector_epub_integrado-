# Nota escrita: unir MI lector con Las notas

> 2026-12-21. Dirección acordada con Juan; el detalle técnico quedó a criterio de Claude. **Nada está programado.** El contrato (§4) es la versión 1, con las correcciones que pidió el chat de Las notas.

## 1. Qué es

Desde MI lector, un toque abre en Las notas la hoja a mano de un pasaje, de un capítulo o del libro entero. Si ya existe, se abre esa; nunca se crea otra. Se escribe solo en la tablet y se ve en todos los dispositivos, dentro de MI lector.

**Ejemplo.** Juan lee el Quijote, subraya «adarga antigua» y toca el subrayado. En la ventana de la nota toca el lápiz, «Escribir a mano». Se abre Las notas en la hoja de ese pasaje, con la cita en una franja fuera de la hoja. Escribe y toca «Volver al libro». El subrayado queda con una marca de lápiz y, al tocarlo, se ve la hoja.

## 2. Decisiones

| Decisión | Quién |
|---|---|
| Empezar ya por el puente, sin esperar a la copia de Las notas en Drive | Juan |
| Dentro de la tablet, las dos apps se comunican directamente, sin internet | Juan |
| Las notas a mano se ven dentro de MI lector, también en el PC y el celular | Juan |
| La portada del libro como portada del cuaderno: deseable, no prioritaria | Juan |
| Las imágenes llegan al PC y al celular por la sincronización de **MI lector** (§3) | Claude, por encargo de Juan |
| Las notas **no** se ejecuta dentro de MI lector (§6) | Claude, por encargo de Juan |
| Cada pasaje es un cuaderno propio | Recomendado por los dos chats |

## 3. Cómo viaja una nota

```
TABLET                                                    PC Y CELULAR
Las notas ──(directo, sin internet)──► MI lector ──Drive──► MI lector
guarda la tinta                        guarda una imagen     muestra la imagen
```

- Las notas guarda la tinta original. MI lector solo pide una imagen de cada página; nunca toca la tinta.
- MI lector sube esas imágenes a su propia carpeta oculta, con la sincronización que ya tiene.
- Así, ver las notas fuera de la tablet **no depende** de la copia de Las notas en Drive (en pausa) ni de que Google permita a una app leer los archivos de la otra. Google no lo documenta y hay [un caso reportado](https://github.com/bigtlb/healthcoach/issues/46) en el que dos clientes del mismo proyecto no compartían datos.
- La copia de Las notas en Drive sigue haciendo falta para otra cosa: **recuperar la tinta** si se pierde la tablet. Mientras esté en pausa, solo sobrevivirían las imágenes.

**Peso.** Imagen WebP de 1600 px de ancho: unos 170 KB una página a medio llenar y 430 KB una muy llena. El SVG actual de esa misma página pesa 1,7 MB. Son páginas simuladas; hay que repetirlo con una real. 500 páginas serían entre 85 y 215 MB en Drive. MI lector no crece de forma apreciable: solo muestra imágenes.

La imagen incluye también el fondo de un PDF, el tipo de hoja y las imágenes o textos añadidos. La forma de la tinta es la misma, pero **el grafito se verá liso, sin grano**, como en el PDF que exporta Las notas.

## 4. Contrato entre las dos apps, versión 1

### 4.1 Identificadores

Los elige MI lector y no cambian nunca. Los nombres son solo la etiqueta inicial.

| Elemento | Id en Las notas |
|---|---|
| Carpeta raíz «MI lector» | `milector-raiz` |
| Carpeta del libro | `milector-libro-{libroId}` |
| Carpeta «Capítulos» | `milector-capitulos-{libroId}` |
| Carpeta «Notas sueltas» | `milector-pasajes-{libroId}` |
| Cuaderno general del libro | `milector-general-{libroId}` |
| Cuaderno de un capítulo | `milector-capitulo-{claveCapitulo}` |
| Cuaderno de un pasaje | `milector-pasaje-{notaId}` |

- `libroId` es el SHA-256 del EPUB (64 caracteres) y `notaId`, el id de la nota en MI lector. Todo id cumple `[a-z0-9-]{1,100}` con el prefijo incluido; si no, MI lector no lanza la petición.
- **`claveCapitulo`** es el SHA-256 en hexadecimal de `libroId`, un salto de línea y el CFI de inicio del capítulo. No se usa `notaId` por dos motivos: al borrar la nota de un capítulo y crearla otra vez recibe otro id, y dos dispositivos sin conexión pueden crear una cada uno. Con esta clave, todas llevan a la misma hoja.
- Un pasaje incluye subrayados, notas al margen y marcadores. El `tipo` de una nota no cambia después de crearla: ninguna función de MI lector lo hace, y debe seguir así.
- Las carpetas se crean al usarlas por primera vez.
- Nombre de un capítulo: `03 · Título`. El número es su posición en el EPUB, con ceros, porque Las notas ordena alfabéticamente; puede no coincidir con el número del capítulo. Nombre de un pasaje: el comienzo de la cita.

### 4.2 Ida: abrir o crear

Un `Intent` explícito al paquete `io.github.jgarro123.lasnotas`, acción `io.github.jgarro123.lasnotas.ABRIR_NOTA`. Es más seguro que un enlace `lasnotas://`, que otra app podría registrar también.

| Dato | Obligatorio | Uso |
|---|---|---|
| `contrato` | sí | `1`. Si es mayor que el conocido, Las notas pide actualizarse |
| `tipo` | sí | `general`, `capitulo` o `pasaje` |
| `cuadernoId` | sí | El de §4.1. Debe corresponder al `tipo` |
| `libroId` | sí | Forma los ids de las carpetas |
| `yaVista` | sí | `true` si MI lector ya vio alguna vez esta hoja (regla 3) |
| `libro`, `nombre` | sí | Etiquetas iniciales, de 1 a 200 caracteres |
| `cita` | no | Franja sobre la hoja, hasta 1000 caracteres. Las versiones de Las notas anteriores a la 0.23.0 la recortan a 300 |
| `portada` | no | Texto con un `content://` de solo lectura, para la carpeta del libro. Ver abajo |

**Portada.** Sigue siendo el contrato 1: una versión de Las notas que no la conozca la ignora, y MI lector no la envía si el libro no tiene.
- La dirección es `content://io.github.jgarro123.milector.fileprovider/portadas/{libroId}`. Va en el dato `portada` y, la misma, en el `ClipData` del `Intent`, que es lo que concede el permiso.
- Es un JPEG, PNG o WebP de 1 MB como máximo; lo normal es un JPEG de 320 px de ancho y unos 50 KB.
- Se envía cada vez que se abre una nota del libro, para que también llegue a las carpetas que ya existían.
- El permiso es temporal y el archivo está en la caché de MI lector: Las notas debe copiarla enseguida, sin retrasar la hoja. Si falta, no se deja leer o está dañada, conserva lo que tuviera la carpeta.
- Cualquier app puede enviar la petición: solo se acepta esa dirección exacta, con el `libroId` de la propia petición, y se comprueban tipo, peso y medidas antes de decodificarla.

Reglas para Las notas:
1. **Abrir o crear es una sola operación y una sola escritura:** las carpetas que falten, el cuaderno y su primera página. Un corte no puede dejar un cuaderno sin páginas.
2. **Si el cuaderno existe, no cambia su nombre ni su carpeta:** Juan pudo moverlo.
3. **Si no existe y `yaVista` es `true`, avisa y pregunta antes de crear.** Es señal de una reinstalación o de datos perdidos; una hoja en blanco sin explicación parecería que la nota se borró.
4. **Papelera:** ofrece restaurar, nunca crea otro, si está allí el cuaderno, una carpeta de su ruta o todas las páginas que le quedan. También si la nota es nueva y su carpeta de destino está en la papelera.
5. El rescate de una biblioteca perdida conserva los `cuadernoId` que empiezan por `milector-`.
6. Si está ocupada, la petición espera; no se descarta. Se atiende una sola vez, aunque gire la pantalla. Una sola pantalla activa (`singleTask` y `onNewIntent`).
7. El origen se guarda en un campo opcional y prescindible: MI lector lo reenvía cada vez.
8. Cualquier app instalada podría enviar esta petición. Se acepta el riesgo porque solo puede abrir o crear, con todo texto e id validado.

### 4.3 Vuelta

«Volver al libro» guarda y lanza un `Intent` explícito a `io.github.jgarro123.milector`, acción `io.github.jgarro123.milector.VER_NOTA`, con `contrato`, `cuadernoId` y, si conserva el origen, `libroId`.

- **El gesto de atrás hace lo mismo** cuando la hoja se abrió desde MI lector. En los dos casos se guarda antes y, si falla, se pregunta.
- MI lector busca el `cuadernoId` en su índice (§4.5) y abre el libro en ese pasaje, también si Android lo había cerrado.
- Si la nota ya no está en MI lector, abre el libro y lo explica. Si tampoco está el libro, lo explica en la biblioteca.

### 4.4 Lectura directa en la tablet

Las notas ofrece un `ContentProvider` de solo lectura, `io.github.jgarro123.lasnotas.milector`:

| Consulta | Devuelve |
|---|---|
| `/notas` | `contrato`, `instalacionId` y los cuadernos `milector-…`: id, estado (`activa` o `papelera`) y `marca` |
| `/notas/{cuadernoId}` | Sus páginas en orden: id, `marca` y `escrita` (`false` si nunca se escribió en ella) |
| `/paginas/{paginaId}?ancho=1600` | La imagen WebP de la página, u «ocupado, reintenta» |

**Nombres exactos.** Un nombre distinto no daría error: MI lector solo dejaría de ver las hojas.

| Consulta | Columnas del cursor |
|---|---|
| `/notas` | `cuadernoId`, `estado`, `marca`. En los extras del cursor (`setExtras`): `contrato` (entero) e `instalacionId` |
| `/notas/{cuadernoId}` | `paginaId`, `marca`, `escrita` (`0` o `1`), `estado` (`activa` o `papelera`) |

- La imagen se pide con `openInputStream`. «Ocupado» es una `FileNotFoundException` cuyo mensaje es exactamente `ocupada`: Android solo deja pasar entre apps algunos tipos de error, y este conserva el mensaje.
- En las dos consultas, «ocupado» llega como `IllegalStateException` con el mismo mensaje. Una lista vacía parecería que las notas se borraron.
- El filtro de `ABRIR_NOTA` en Las notas y el de `VER_NOTA` en MI lector llevan la categoría `DEFAULT`; sin ella Android no encuentra la pantalla.
- MI lector lee esto al arrancar, al volver a primer plano y al recuperar el foco, y reintenta hasta seis veces si está ocupada.

- **`marca`** es un texto opaco en hexadecimal minúsculo que cambia si cambia cualquier cosa visible: tinta, objetos, tipo de hoja o la forma de dibujar de Las notas. Solo se compara por igualdad. `versionContenido` no sirve: no sube al cambiar el tipo de hoja y puede repetirse tras restaurar una copia.
- Las notas pasa al archivo lo último escrito antes de responder.
- **Que algo no aparezca no significa que se borró.** Solo `papelera` lo significa (§5).
- `ancho` es un máximo y hay un tope para páginas muy largas. MI lector lee el tamaño real de la imagen.
- Una imagen a la vez, en segundo plano. Si Juan está escribiendo, Las notas responde «ocupado» y MI lector muestra la anterior mientras reintenta.
- MI lector pregunta al volver a primer plano, así también ve lo que se escribió entrando directamente en Las notas.

**Seguridad.** Las dos apps se firman con claves distintas, así que no sirve un permiso de tipo `signature`.
- Las notas comprueba en cada consulta y en cada imagen el paquete que llama y su certificado. MI lector comprueba el de Las notas antes de enviarle una cita. Cada app declara a la otra en `<queries>`.
- Una página se autoriza por el cuaderno en el que está en ese momento, no por conocer su id. Fuera de los cuadernos `milector-…` no se puede leer nada.
- Un APK de pruebas solo se acepta en una versión de pruebas.
- Huellas SHA-256 de los certificados de publicación. Son públicas: viajan en cada APK.

| App | Huella |
|---|---|
| MI lector | `cf53d01fe5ddc81c22d9f437cc2352bbe851280d302d832a9a317623c8e216ae` |
| Las notas | `f8674dedf1882b5fb0e4ed9b1f3f4fe4b4c9c53f68dfc7114e842a70f6bb5d9d` |

### 4.5 En el Drive de MI lector

En `appDataFolder`, siguiendo la regla de que cada dispositivo escribe solo sus archivos:

```
escritas/{dispositivoId}.json                       índice: cada hoja con su tipo, libro, capítulo o nota, estado y páginas
escritas/{dispositivoId}/{paginaId}-{marca}.webp    las imágenes
```

- El índice existe también en local y se escribe **antes** de abrir Las notas: sirve para la vuelta y para saber si una hoja ya se vio.
- Primero se suben las imágenes y después el índice, para que no anuncie algo que aún no está.
- Una nota o página que falta en el proveedor **no se quita del índice**. Lo mismo si cambia `instalacionId`.
- Cada página del índice lleva el id de su imagen en Drive. Sin él, los demás saben que hay tinta aunque todavía no puedan verla, y no tratan la nota como vacía.
- El PC y el celular **descargan todas las imágenes al sincronizar**, igual que los libros, y las guardan para verlas sin internet. Hasta que llega la nueva se ve la anterior.
- Cuando una página cambia, su imagen anterior **se borra** de Drive, después de publicar la nueva. Cada dispositivo borra solo las suyas; la carpeta oculta no tiene papelera.
- Solo se publica lo que Las notas mostró en ese dispositivo. Lo recibido no se vuelve a publicar.
- Si dos índices conocen la misma página (al reinstalar MI lector queda el antiguo), vale lo de este dispositivo y después el índice más reciente.
- Si otro dispositivo ya tenía la hoja, `yaVista` va en `true`: Las notas pregunta antes de crear una en blanco.
- Una versión anterior de MI lector ignora esta carpeta.
- **No se añade un `tipo` nuevo a las notas:** la app publicada rechaza el archivo completo si encuentra uno desconocido, y dejaría de sincronizar ese libro.

### 4.6 Enlaces dentro de los cuadernos

Ampliación opcional del contrato 1, pedida por Juan el 2026-12-23: [`cuadernos-enlazados.md`](cuadernos-enlazados.md), §5.

## 5. Que ninguna nota se pierda

| Situación | Qué ocurre |
|---|---|
| Se borra el subrayado en MI lector | La tinta sigue en Las notas. MI lector lo dice al borrar («La hoja sigue en Las notas») y «Deshacer» recupera el vínculo, porque el id no cambia |
| Se borra en Las notas | Va a su papelera. MI lector conserva la última imagen, lo indica y al tocar el lápiz se ofrece restaurar |
| Se borra la nota de un capítulo y se crea otra | Se abre la misma hoja: su id depende del capítulo, no de la nota |
| Se reinstala Las notas o se pierden sus datos | MI lector conserva las últimas imágenes, que podrían ser la única copia. Las notas pregunta antes de crear una hoja en blanco |
| Se renombra o se mueve | Nada: el vínculo es el id |
| No hay internet | En la tablet todo funciona. Las imágenes se suben después |
| Las notas no está instalada o es antigua | El lápiz lo explica. Lo demás funciona igual y las imágenes ya guardadas se siguen viendo |
| Una nota sin texto pero con tinta | **Cuenta como nota.** Hoy la app solo mira el texto; los casos por corregir están debajo |
| Se abre y no se escribe nada | No se muestra marca de lápiz. No se borra nada |
| El mismo libro en otra edición del EPUB | Es otro `libroId` y tendrá otras notas, igual que hoy |

**Dónde la app confunde «sin texto» con «vacía».** Lo resuelve una sola función en `core` que diga si una nota está vacía, contando la tinta. La usan todos estos lugares:

| Lugar | Qué pasa hoy sin texto |
|---|---|
| Esquina de la página (`pantalla-notas.ts`, `marcadores.ts`) | Un toque **quita** el marcador y su rótulo dice «Quitar marcador». Con tinta debe abrir la nota |
| Entrada del cuaderno (`hojas-notas.ts`) | Cerrarla la **borra**, y si nunca tuvo texto ni siquiera ofrece «Deshacer» |
| Aviso al borrar (`aviso-deshacer.ts`) | Dice «Subrayado borrado» o «Marcador quitado», sin mencionar que tenía una nota a mano |
| «Una nota te encuentra» (`core/sorpresa.ts`) | Solo salen los subrayados. Las demás notas con tinta se incluyen en la etapa 3, cuando se pueda mostrar la hoja |

## 6. Por qué no meter Las notas dentro de MI lector

- MI lector es una página web dentro de una app. Las notas dibuja con componentes propios de Android porque su prioridad es que el lápiz responda sin retraso.
- Incluirla dentro significaría dos copias de la misma app, cada una con sus cuadernos: justo lo que podría separar o duplicar notas.
- Pesaría más y no serviría en Windows.

Lo que sí da casi la misma sensación es ver **el libro a un lado y la hoja al otro**. Android permite pedir que una app se abra en pantalla dividida, aunque no lo garantiza ([documentación](https://developer.android.com/guide/topics/large-screens/multi-window-support)). Va en la etapa 3 y hay que probarlo en la tablet de Juan.

## 7. Límites que hay que aceptar

- Lo escrito a mano **no se puede buscar** en MI lector y el conector de Claude no lo encuentra. Conviene añadir unas palabras con el teclado a lo que se quiera encontrar.
- En el PC y el celular se ve, no se edita.
- La imagen llega a los demás dispositivos cuando MI lector se abre en la tablet con internet después de escribir. Con «Volver al libro» ocurre solo.

## 8. Qué construye cada proyecto

### Etapa 1: el puente en la tablet

**Estado (2026-12-22):** la parte de MI lector está programada en la rama `claude/nota-escrita-1ec964` y probada con Las notas simulada. La de Las notas está programada en su rama `puente-milector` (`953f293`). Juan probó las dos juntas en la tablet el 2026-12-22, con versiones firmadas sin publicar (MI lector 0.5.3 de prueba y Las notas 0.7.1), y confirmó que funciona. No detalló qué casos recorrió.

Decisiones tomadas al programar:
- **El cuaderno a mano aparece en MI lector cuando ya tiene tinta**, como una entrada con id `general-{libroId}`. Antes solo está en el índice: así, abrirlo y no escribir no deja una entrada en blanco en todos los dispositivos.
- El índice y las imágenes van en la tabla `datos` de IndexedDB, sin subir la versión de la base de datos. Así se puede volver a una versión anterior de la app.
- Si MI lector se reinstala, vuelve a unir las hojas de Las notas con sus notas por el id.
- Hasta la etapa 2, el PC y el celular no saben qué pasajes tienen tinta. Quitar allí un marcador sin texto lo quita también en la tablet; la hoja sigue en Las notas. Un dispositivo con la 0.6.0 o anterior sigue así.

**MI lector**
- Complemento de Android (Kotlin) que abre una nota, recibe la vuelta y lee el proveedor. Declara el paquete de Las notas en `<queries>`.
- Botón de lápiz en las tres ventanas que ya existen: nota del pasaje (también la de un marcador), capítulo y cuaderno. Solo aparece en la tablet. Guarda la nota en MI lector **antes** de abrir Las notas.
- La hoja a mano visible en esas ventanas, y la marca de lápiz en el cajón.
- Una nota con tinta nunca se trata como vacía: la función común y los lugares de §5, cada uno con su prueba.
- Pruebas con Las notas simulada: no instalada, nota nueva, existente, en papelera, desaparecida, reinstalada y ocupada.

**Las notas**
- Ids recibidos de fuera, abrir o crear en una sola operación, papelera y rescate (§4.2).
- Recibir la petición, franja con la cita, «Volver al libro» y gesto de atrás (§4.3).
- Proveedor de solo lectura con imágenes (§4.4).
- Empieza cuando estén en `main` las ramas `hoja-objetos` y `gestos-comodidad`, que cambian los mismos archivos.

**Terminada cuando**, en la tablet y en modo avión, Juan escribe en un pasaje, vuelve, ve la hoja, la abre de nuevo y sigue siendo la misma después de renombrarla.

### Etapa 2: PC y celular

**Estado (2026-12-22):** programada en la rama `claude/nota-escrita-1ec964` y probada con Drive y Las notas simulados. Falta la prueba real entre la tablet y otro dispositivo.

**MI lector:** subir y descargar imágenes (§4.5), guardarlas sin conexión y mostrarlas. Está en `sincronizar-escritas.ts`, después de las notas y sin poder retenerlas.
**Las notas:** nada.

### Etapa 3: mejoras

- Portada del libro en su carpeta. MI lector ya la envía (§4.2), en la rama `claude/nota-escrita-1ec964`; falta que Las notas la reciba y la muestre.
- Libro y hoja lado a lado.
- Mostrar notas a mano en «Una nota te encuentra».
- En Las notas, retomar su copia en Drive y decidir si estos cuadernos generan allí un PDF cada uno.

## 9. Por comprobar en la tablet

1. Que «Volver al libro» y el gesto de atrás regresen al pasaje, también si Las notas ya estaba abierta o Android cerró MI lector.
2. Que MI lector pueda leer el proveedor si Android cerró Las notas.
3. El peso y la nitidez de una página real a 1600 px, en el PC y en el celular.
4. Cuánto tarda la imagen al volver, y que dibujarla no retrase el lápiz en pantalla dividida.

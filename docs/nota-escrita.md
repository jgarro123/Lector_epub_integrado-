# Nota escrita: unir MI lector con Las notas

> 2026-12-21. Dirección acordada con Juan; el detalle técnico quedó a criterio de Claude. **Nada está programado.** El contrato (§4) es la versión 1 y falta que el chat de Las notas lo revise.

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

La imagen también incluye lo que el SVG no resuelve solo: el fondo de un PDF y las texturas.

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
| Cuaderno de un capítulo | `milector-capitulo-{notaId}` |
| Cuaderno de un pasaje | `milector-pasaje-{notaId}` |

- `libroId` es el SHA-256 del EPUB (64 caracteres) y `notaId`, el id de la nota en MI lector. Regla: `[a-z0-9-]{1,100}`.
- Las carpetas se crean al usarlas por primera vez.
- Nombre de un capítulo: `03 · Título`, con ceros, porque Las notas ordena alfabéticamente. Nombre de un pasaje: el comienzo de la cita.

### 4.2 Ida: abrir o crear

Un `Intent` explícito al paquete `io.github.jgarro123.lasnotas`, acción `io.github.jgarro123.lasnotas.ABRIR_NOTA`. Es más seguro que un enlace `lasnotas://`, que otra app podría registrar también.

| Dato | Obligatorio | Uso |
|---|---|---|
| `contrato` | sí | `1`. Si es mayor que el conocido, Las notas pide actualizarse |
| `tipo` | sí | `general`, `capitulo` o `pasaje` |
| `libroId`, `notaId` | sí (`notaId` no en `general`) | Forman los identificadores |
| `libro`, `nombre` | sí | Etiquetas iniciales, de 1 a 200 caracteres |
| `cita` | no | Franja sobre la hoja, recortada a 300 caracteres |
| `portada` | no | `content://` con permiso temporal de lectura. Etapa 3 |

Reglas para Las notas:
1. **Abrir o crear es una sola operación.** Si el cuaderno existe, no cambia su nombre ni su carpeta: Juan pudo moverlo.
2. **Si está en la papelera** el cuaderno, su única página o una carpeta que lo contiene, ofrece restaurar. Nunca crea otro.
3. El rescate de una biblioteca perdida conserva los `cuadernoId` que empiezan por `milector-`.
4. Si está ocupada, la petición espera; no se descarta. Se atiende una sola vez, aunque gire la pantalla. Una sola pantalla activa (`singleTask` y `onNewIntent`).
5. El origen se guarda en un campo opcional y prescindible: MI lector lo reenvía cada vez.
6. Una petición solo puede abrir o crear. Todo texto e identificador se valida.

### 4.3 Vuelta

«Volver al libro» guarda y lanza un `Intent` explícito a `io.github.jgarro123.milector`, acción `io.github.jgarro123.milector.VER_NOTA`, con `tipo`, `libroId` y `notaId`, que Las notas deduce del id del cuaderno. En el general, `libroId` basta. En un pasaje o capítulo, el id solo contiene `notaId`; si falta el origen, MI lector busca el libro por la nota. Si Android cerró MI lector mientras tanto, este abre el libro en ese pasaje.

### 4.4 Lectura directa en la tablet

Las notas ofrece un `ContentProvider` de solo lectura, `io.github.jgarro123.lasnotas.milector`:

| Consulta | Devuelve |
|---|---|
| `/notas` | Los cuadernos `milector-…`: id, estado (`activa` o `papelera`) y fecha del último cambio |
| `/notas/{cuadernoId}` | Sus páginas en orden: id, ancho, alto y `versionContenido` |
| `/paginas/{paginaId}?ancho=1600` | La imagen WebP de la página |

- Solo expone cuadernos `milector-…`; el resto de las notas de Juan no se puede leer por aquí.
- **Las dos apps se firman con claves distintas**, así que no sirve un permiso de tipo `signature`. Las notas comprueba en cada consulta el paquete que llama y la huella de su firma, y rechaza a los demás. El APK de pruebas solo se acepta en la versión de pruebas.
- Dibujar la imagen va en un hilo de fondo y nunca retrasa el lápiz.
- MI lector pregunta al volver a primer plano, así también ve lo que se escribió entrando directamente en Las notas.

### 4.5 En el Drive de MI lector

En `appDataFolder`, siguiendo la regla de que cada dispositivo escribe solo sus archivos:

```
escritas/{dispositivoId}.json                         índice: cuadernoId → páginas, versiones, estado
escritas/{dispositivoId}/{paginaId}-{version}.webp    las imágenes
```

- Primero se suben las imágenes y después el índice, para que no anuncie algo que aún no está.
- El PC y el celular descargan una imagen al abrirla y la guardan para verla sin internet.
- Una versión anterior de MI lector ignora esta carpeta.
- **No se añade un `tipo` nuevo a las notas:** la app publicada rechaza el archivo completo si encuentra uno desconocido, y dejaría de sincronizar ese libro.

## 5. Que ninguna nota se pierda

| Situación | Qué ocurre |
|---|---|
| Se borra el subrayado en MI lector | La tinta sigue en Las notas. MI lector lo avisa antes y «Deshacer» recupera el vínculo, porque el id no cambia |
| Se borra en Las notas | Va a su papelera. MI lector conserva la última imagen, lo indica y al tocar el lápiz se ofrece restaurar |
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

**MI lector**
- Complemento de Android (Kotlin) que abre una nota, recibe la vuelta y lee el proveedor. Declara el paquete de Las notas en `<queries>`.
- Botón de lápiz en las tres ventanas que ya existen: nota del pasaje (también la de un marcador), capítulo y cuaderno. Solo aparece en la tablet. Guarda la nota en MI lector **antes** de abrir Las notas.
- La hoja a mano visible en esas ventanas, y la marca de lápiz en el cajón.
- Una nota con tinta nunca se trata como vacía: la función común y los lugares de §5, cada uno con su prueba.
- Pruebas con Las notas simulada: no instalada, nota nueva, existente y en papelera.

**Las notas**
- Ids recibidos de fuera, abrir o crear en una sola operación, papelera y rescate (§4.2).
- Recibir la petición, franja con la cita y «Volver al libro» (§4.3).
- Proveedor de solo lectura con imágenes (§4.4).
- Empieza cuando estén en `main` las ramas `hoja-objetos` y `gestos-comodidad`, que cambian los mismos archivos.

**Terminada cuando**, en la tablet y en modo avión, Juan escribe en un pasaje, vuelve, ve la hoja, la abre de nuevo y sigue siendo la misma después de renombrarla.

### Etapa 2: PC y celular

**MI lector:** subir y descargar imágenes (§4.5), guardarlas sin conexión y mostrarlas. Conviene hacerla después de la prueba real de sincronización PC–tablet, que sigue pendiente.
**Las notas:** nada.

### Etapa 3: mejoras

- Portada del libro en su carpeta y sus cuadernos. MI lector ya guarda una miniatura.
- Libro y hoja lado a lado.
- Mostrar notas a mano en «Una nota te encuentra».
- En Las notas, retomar su copia en Drive y decidir si estos cuadernos generan allí un PDF cada uno.

## 9. Por comprobar en la tablet

1. Que el gesto de atrás vuelva al libro cuando Las notas ya estaba abierta.
2. Que MI lector pueda leer el proveedor si Android cerró Las notas.
3. El peso y la nitidez de una página real a 1600 px, en el PC y en el celular.
4. Que pedir la imagen al volver no se note como una espera.

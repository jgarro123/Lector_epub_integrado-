# MI lector — Sistema de diseño

> Versión 1 · 2026-12-14 · Dirección elegida con el usuario: **«Ficha»**, paleta **Manila** (claro y oscuro).
> Prototipos en `diseno/prototipos/` (se ven con la configuración `prototipos` de `.claude/launch.json`, en `http://localhost:4310/`).

## 1. La idea

MI lector es **el fichero de una biblioteca**. Cada libro es una ficha de cartulina, con renglones, la línea roja del encabezado y los datos escritos a máquina; el estado se marca con sello. La huella SHA-256 que identifica el libro se convierte en su **signatura** («a3f9·c21e»).

Encaja con lo que es el producto: un sistema de notas. Una nota también es una ficha.

### La regla de los dos mundos

| | **El archivo** (afuera) | **La página** (adentro) |
|---|---|---|
| Qué es | Biblioteca, barras, paneles, ajustes y, más adelante, el cajón de notas y la historia lectora | El texto del libro |
| Letra | IBM Plex Mono: máquina de escribir limpia, en mayúsculas espaciadas para los rótulos | Newsreader: serif hecha para pantalla, con tamaño óptico |
| Carácter | Personalidad y algo de humor: fichas, renglones, sellos, pestañas de cartón | Silencio: papel limpio, sin ornamento. El libro manda |
| Dónde se define | `app/src/styles.css` | `app/src/tema-libro.ts` (foliate `setStyles`) |

Las **notas** viven en la frontera: son lo tuyo dentro del libro. Por eso se ven como pequeñas fichas sobre la página (se diseñarán en la Fase 2; ver §8).

### Lo que no hacemos (para que no parezca «hecho por IA»)

- Nada de degradados de colores, brillos, sombras difusas por todas partes ni esquinas muy redondeadas. Es papel: radio de 0 a 2 px y sombras duras de tinta.
- Nada de emojis como iconos. Los símbolos son tipográficos (‹ › ✕ ·) o dibujados con trazo.
- Nada de sans-serif genérica. Dos letras con oficio, cada una en su mundo.
- Un solo color fuerte por pantalla (el acento), usado para lo que importa: la acción principal, la línea roja, los sellos.

## 2. La plantilla de color

Un tema son **cuatro colores por modo**. Todo lo demás se deriva. El motor está en `app/src/tema.ts` (con la aritmética en `app/src/tema-color.ts`) y sus pruebas, en `app/src/tema.test.ts`.

| Entrada | Papel | Ejemplo Manila claro / oscuro |
|---|---|---|
| `papel` | Fondo, la cartulina | `#ebe2cc` / `#1e1d1a` |
| `tinta` | Texto principal | `#262422` / `#e8dfcb` |
| `acento` | Lo que importa: acción principal, línea roja, sellos | `#b3392a` / `#e67c64` |
| `apoyo` | Información secundaria con color: signatura, renglones, enlaces | `#2f5f8f` / `#86aee0` |

### Derivados

Las mezclas se hacen en **OKLab**, un espacio de color en el que una mezcla al 50 % se ve realmente a medio camino (en RGB los colores se ensucian).

| Variable CSS | Cómo se obtiene | Para qué |
|---|---|---|
| `--superficie` | papel + 6 % de tinta | Fichas y tarjetas |
| `--hundido` | papel + 13 % de tinta | Pestañas, carriles de progreso |
| `--borde` | papel + 20 % de tinta | Bordes finos |
| `--tenue` | tinta + 38 % de papel, con contraste ≥ 4,5 | Texto secundario |
| `--sobre-acento` | papel o tinta, el que más contraste dé | Texto del botón principal |
| `--acento-suave` | papel + 15 % de acento | Avisos, selección |
| `--renglon` | superficie + 28 % de apoyo (22 % en oscuro) | Renglones de las fichas |
| `--claude` | gris de tinta, con contraste ≥ 3 | Todo lo que es de Claude (§6) |
| `--mesa` | papel + 20 % de tinta (en oscuro, papel + 30 % de negro) | El velo detrás de un panel |
| `--fuerza-marca` | 50 % en claro, 38 % en oscuro | Opacidad de los subrayados del usuario |
| `--fondo`, `--texto`, `--aviso` | alias de papel, tinta y acento suave | Nombres anteriores al motor, que se conservan |

### Contraste garantizado

El motor **corrige** la paleta si hace falta: oscurece un color sobre fondo claro, o lo aclara sobre fondo oscuro, lo justo para llegar al mínimo, conservando su tono.

- `tinta` sobre `papel`: **≥ 7** (WCAG AAA, para leer mucho rato).
- `tenue` sobre papel, superficie y hundido: **≥ 4,5**.
- `acento` y `apoyo` sobre papel y superficie: **≥ 4,5**. No se exige sobre lo hundido, porque ahí nunca van como texto; exigirlo oscurecería el rojo de Manila sin necesidad.
- Texto sobre el acento: **≥ 4,5**.
- Trazo de Claude: **≥ 3** (elemento gráfico).

Por eso Manila claro entra con `#b3392a` y sale con `#a53426`: un rojo apenas más profundo, que se lee bien también sobre la ficha.

### Temas incluidos

`manila` (predeterminado), `archivo-verde` y `papel-copia`. Para añadir uno, se agrega un objeto a `TEMAS` en `tema.ts`; las pruebas comprueban solas sus contrastes en claro y en oscuro.

### Modo

La preferencia se guarda solo en el dispositivo (`localStorage`, clave `mi-lector.tema`): `{ tema, modo }`, con modo `claro`, `oscuro` o `sistema` (predeterminado). Con `sistema`, la app sigue al dispositivo **en vivo**: si la tablet pasa a modo noche, la app y el libro abierto cambian sin recargar. El motor también pone el color de la barra de estado de Android (`<meta name="theme-color">`).

El tema y el modo se eligen en el panel «Aa» (§7 bis).

## 3. Tipografía

Las dos fuentes son libres (SIL Open Font License) y van **empaquetadas con la app** mediante Fontsource (`app/src/fuentes.ts`): funcionan sin internet.

| Uso | Letra | Detalle |
|---|---|---|
| Rótulos, botones, pestañas | IBM Plex Mono 500, 11–12 px, MAYÚSCULAS, espaciado 0,05–0,1 em | La «máquina» |
| Datos (autor, porcentajes, signatura) | IBM Plex Mono 400, 11–12 px | |
| Títulos de libros en la interfaz | Newsreader 19 px (28 px en la ficha destacada) | El nombre del libro siempre en la letra de la página |
| Texto del libro | Newsreader, interlineado 1,55, con guiones | De noche, peso 370 en vez de 400: el texto claro sobre fondo oscuro parece más grueso |

El interior del libro no ve las fuentes de la app (cada capítulo es un documento aparte), así que `cssFuentesLibro()` vuelve a declarar Newsreader con direcciones absolutas.

## 4. Espacio y forma

- **Renglón de 26 px:** las fichas se rayan cada 26 px y el texto de la ficha se apoya en esos renglones.
- **Espaciado** de 4 en 4: `--e1` 4 · `--e2` 8 · `--e3` 12 · `--e4` 16 · `--e5` 20 · `--e6` 28.
- **Radio** `--radio`: 2 px. Solo las pestañas de cartón llevan 8 px arriba.
- **Toque:** `--toque` 36 px, que sube a 44 px en pantallas táctiles (`pointer: coarse`).
- **Bordes:** 1 px `--borde` para fichas; 1,5 px de tinta para botones; 2 px de tinta para separar la barra y el pie.

## 5. Componentes

**Botón.** Rótulo a máquina, borde de tinta de 1,5 px y sombra dura de 2 px que desaparece al pulsar, como una tecla que se hunde. El botón principal de cada pantalla lleva el acento (`#btn-abrir`, `#btn-conectar`, `#btn-descargar`). En el lector, los botones de la barra pierden borde y sombra: la página manda.

**Ficha.** Fondo `--superficie`, borde de 1 px, renglones de `--renglon` y la línea roja de 1,5 px bajo el primer renglón. Las fichas se apilan compartiendo borde.

**Pestaña.** Separador de cartón (`--hundido`, radio 8 px arriba) con un rótulo en mayúsculas. Agrupa las fichas.

**Sello.** Mayúsculas espaciadas, borde de 1,5–2 px del acento, girado unos grados. Para estados: «Leyendo», «Terminado 18 feb», «¿Quitar? Toca otra vez».

**Signatura.** Los 8 primeros caracteres de la huella del libro, en dos grupos, en `--apoyo` (`app/src/ficha.ts`).

**Panel.** Una ficha sobre un velo de `--mesa` (el panel de Google Drive).

**Barra superior.** «MI» en negativo, como la etiqueta de un cajón, y luego «LECTOR». En el lector muestra el título del libro en Newsreader cursiva.

### La biblioteca

Es una **lista de fichas** (decidido con el usuario), no una cuadrícula. Se construye solo con CSS sobre el marcado de `pantalla-biblioteca.ts`:

- La **primera ficha** es el último libro leído: va grande, bajo la pestaña «Leyendo ahora», con la portada ligeramente girada y el agujero de la varilla del fichero.
- Las demás, bajo la pestaña «Biblioteca»: portada pequeña, autor y signatura en el primer renglón, título y porcentaje en el segundo, barra de progreso en el tercero.
- Sin portada, se dibuja un lomo del color del libro (`--color-libro`, que calcula el backend) con el título.
- En la esquina, un botón pequeño (una «i» en un círculo) abre la **ficha del libro**. «Quitar» vive ahí, al final; al primer toque se vuelve un sello de advertencia.
- **Encontrar un libro** (PROVISIONAL, tarea 008). Con menos de seis libros solo hay una lupa a la altura del rótulo, sin ocupar sitio; con seis o más, la búsqueda es un renglón a la vista. «Filtrar» abre una ficha con los filtros y el orden, como en el cajón. Lo que esté puesto se ve como etiqueta, y al buscar o cambiar el orden todas las fichas son iguales: ninguna va destacada.
- **La ficha del libro** (PROVISIONAL, tarea 008) usa la hoja de las notas. Orden: portada, título, autores (enlaces), edición y páginas; la historia contada en frases, sin cifras; las acciones; la sinopsis; «Más datos» plegado y «Quitar». Un libro terminado lleva su sello.

## 6. Claude y los colores del usuario

- **Lo de Claude nunca usa colores de la paleta**, ni del tema ni del usuario. Se distingue por **forma**: trazo punteado o discontinuo en `--claude`, un asterisco dibujado (seis rayos, no un emoji) y la palabra «Claude». Vale para sus notas, sus marcas en el texto, su ficha en el cajón y sus espinas en el mapa.
- **Los subrayados del usuario** son suyos y libres. Se pintan translúcidos, con su color al `--fuerza-marca` sobre el papel, sin cambiar el color del texto. Así cualquier color se lee en claro y en oscuro, y el tema nunca choca con ellos.

### Subrayar y anotar (entrega 2.1)

- **Dónde:** la barra de selección y el globo de la nota son **hojas fijas abajo**, pegadas encima del pie (`--alto-pie`), porque en Android el menú del sistema (Copiar, Compartir) sale encima de la selección. Suben con una animación corta, que se desactiva si el dispositivo pide menos movimiento.
- **Colores:** cuadritos de tinta, como tampones, con un borde del mismo color algo oscurecido. El elegido lleva un marco de tinta. El «+» (selector amplio de color) va con borde discontinuo.
- **Estilos:** cada botón muestra cómo queda la marca («Fondo» resaltado, «Línea» subrayada, «Ondulado» con onda), en Newsreader y con el color de la nota.
- **El globo es una ficha:** un encabezado «Tu nota» con la línea roja debajo, la cita entre comillas angulares y marcada con el mismo estilo que en el libro, y la nota escrita **sobre los renglones** de la ficha. El editor usa los mismos renglones: se escribe en la ficha. El estilo y «Borrar» van tras el texto. **Los colores se quedan fijos al pie, tras una línea discontinua** (Juan, 2026-12-23): un toque en la marca y otro en el color, sin desplazarse, también con una nota larga o una hoja a mano. Van abajo porque la ficha crece hacia arriba y ese borde no se mueve al cargar la hoja. Cambiar el color no quita el cursor ni cierra el teclado. «Borrar» se vuelve sello al primer toque y «✕» va en la esquina.
- **Se guarda sola:** sin botones de Guardar, Cancelar ni Editar. Tocar el texto lo vuelve editable. Tras cada guardado, junto a la ✕ aparece «guardada ✓» en el tono tenue, que se desvanece solo (`#globo-nota[data-estado="guardada"]`).
- **Nota larga** (`.larga`, más de unos 280 caracteres o varios párrafos): la ficha crece hasta el 72 % de la altura y la letra sube a 18 px.
- **Nota de Claude** (`.de-claude`, Fase 5): borde y encabezado discontinuos en `--claude`, sin colores de la paleta.
- **Marcas dentro del libro** (foliate las dibuja en SVG sobre el texto):
  - **Fondo:** de día, opacidad 0,55 con mezcla `multiply`, como la tinta de un resaltador sobre papel (el texto sigue negro). De noche, opacidad 0,3 con mezcla normal.
  - **Línea y ondulado:** el color se ajusta lo justo para destacar sobre el papel, con contraste ≥ 3 (`trazoLegible` en `tema-libro.ts`). Un amarillo de resaltador, por ejemplo, se vuelve ocre de día. El color guardado en la nota no cambia.
- **Paleta de partida de cada libro** (`core/paleta.ts`): `#f2c94c #8fcf7a #7fb8e6 #f19a8e #bb9be6`. Se comprobó sobre Manila en claro y en oscuro, y se queda.

### Escalas de nota (entrega 2.2a)

Funciones hechas por Codex (`hojas-notas.ts`); aspecto en el bloque «Notas 2.2a» de `styles.css`. Todas siguen el patrón del globo: ficha, encabezado a máquina con la línea roja y escritura sobre renglones.

- **Al margen:** el globo dice «Al margen». La cita no va subrayada: lleva una barrita de tinta, como una anotación en el margen de un libro. En el texto se dibuja un punto.
- **Varias notas en un pasaje:** «1 de 3» a máquina y «Siguiente ›» en el tono del apoyo, bajo el encabezado.
- **Nota del capítulo:** el rótulo «Nota del capítulo ·» a máquina y el título del capítulo en Newsreader cursiva.
- **Cuaderno del libro:** entradas como un diario. La fecha va a máquina, en el tono del apoyo (como un fechador); el texto, sobre renglones; «Editar» discreto. «+ Nueva entrada» lleva el acento.
- **Marcadores:** cada uno con su cinta roja. El capítulo y el porcentaje van a máquina; el comienzo del texto, en cursiva. En el pie, «Página marcada» lleva la misma cinta.
- **Menú de notas:** una ficha que cae de la barra, con borde y sombra dura de tinta.
- **Error:** un sello rojo arriba, que no tapa el texto.

## 7. La página (el lector)

`estilosLibro()` (`app/src/tema-libro.ts`) genera el CSS que foliate inyecta en cada capítulo con `renderer.setStyles()`. `main.ts` lo vuelve a aplicar cuando cambia el tema (`Lector.ponerEstilos`).

- **«La página es nuestra»:** el texto corrido usa Newsreader y los colores del tema aunque el EPUB traiga los suyos, para que todos los libros se lean igual de cómodos, sobre todo de noche. Se respetan el código (que va en Plex Mono) y las imágenes. Si algún día hace falta, se añadirá un ajuste «respetar la tipografía del libro».
- Enlaces en `--apoyo`; selección en acento muy diluido.
- De noche: letra un poco más fina e imágenes al 88 % de brillo, para no deslumbrar.

## 7 bis. La página a tu medida (panel «Aa»)

Decidido con el usuario el 2026-12-14: los ajustes de lectura se abren **mientras se lee**, con el botón «Aa» de la barra del lector, y **valen para todos los libros** de ese dispositivo. No hay pantalla de ajustes aparte: tema y modo también viven en este panel.

- **Por dispositivo:** se guardan en `localStorage` (`mi-lector.pagina` y `mi-lector.tema`). No se sincronizan, porque la tablet de noche y el PC de día piden cosas distintas.
- **Valores de partida** (`predeterminada()` en `tipografia.ts`), con Newsreader, justificado, guiones y sangría en ambos:

  | Dispositivo | Tamaño | Interlineado | Márgenes | Letras por línea |
  |---|---|---|---|---|
  | Tablet (puntero táctil) | 20 px | 1,6 | medio | 65 |
  | PC | 19 px | 1,55 | amplio | 70 |

- **Opciones:** letra (11), tamaño de 14 a 32 px sobre una regla de imprenta con A− y A+, interlineado (1,3 a 1,9), márgenes (estrecho, medio o amplio), letras por línea (45 a 75), una o dos columnas, justificada o en bandera, guiones, grosor (fino, normal o firme) y párrafos con sangría o con espacio. Además, tema y modo (como el dispositivo, claro u oscuro).
- **Cómo llega al libro:** la tipografía va por CSS (`cssPagina`). Los márgenes, el ancho y las columnas van como atributos del paginador de foliate (`atributosPaginador`): `margin` (arriba y abajo), `gap` (a los lados), `max-inline-size` (≈ letras × tamaño × 0,5) y `max-column-count`.
- **Grosor:** de noche, 30 unidades menos. Las letras estáticas solo traen 400 y 700, y EB Garamond y Alegreya no bajan de 400.
- **Pantalla al leer** (PROVISIONAL, en «Más ajustes» y solo en Android): «Siempre encendida», de partida, o «Se apaga sola». Con un libro delante, la pantalla no se apaga ni se atenúa; en la biblioteca, en otra app o al bloquear, manda Android. Lo pidió Juan el 2026-12-22. Está en `pantalla-encendida.ts` y se guarda en `mi-lector.pantalla-encendida`.

### El catálogo de letras

Las once van empaquetadas (`app/src/catalogo-fuentes.ts`), solo con el alfabeto latino básico, que basta para el español. Newsreader trae también el latino extendido.

| Letra | Por qué está |
|---|---|
| Newsreader | La de la casa: editorial, con tamaño óptico |
| Literata | La de Google Play Libros, hecha para leer libros en pantalla |
| Source Serif 4 | Sobria y muy clara |
| EB Garamond | Garamond clásica, del siglo XVI |
| Crimson Pro | De libro antiguo, más ligera |
| Spectral | Elegante y fina |
| Alegreya | Caligráfica y viva |
| Libre Caslon | La de los libros ingleses del XVIII |
| Gentium Book | Muy legible, con acentos de muchos idiomas |
| IBM Plex Serif | Hermana de la letra de la interfaz |
| Atkinson Hyperlegible | Sin serifa, para baja visión |

**Añadir una letra:** no se importa desde la app. Se pide en una conversación de desarrollo, se instala su paquete de Fontsource, se añade a `CATALOGO` y sale en la siguiente versión. Las pruebas comprueban que traiga redonda y cursiva.

### Pantallas bajas (el celular en horizontal)

Pedido del usuario el 2026-12-14, al ver el celular en horizontal: las dos barras se comían casi la mitad de la pantalla.

- Con menos de 540 px de alto (`ALTO_COMPACTO` en `modo-compacto.ts` y la `@media` de `styles.css`), al leer **se esconden la barra y el pie**: el libro ocupa toda la pantalla. El margen de arriba y abajo del libro baja a 14 px.
- Queda una **pestaña de cartón «MI»** colgando del borde de arriba. Al tocarla, las barras aparecen **encima** del libro, sin moverlo (si cambiara de alto, se volvería a paginar).
- Se esconden solas al pasar de página o tras 5 s sin tocarlas, salvo que haya una hoja abierta (panel «Aa», nota o selección).
- El aviso de versión nueva no aparece mientras se lee en este modo; se ve en la biblioteca.

### Estados vacío y de error

- **Biblioteca vacía:** una ficha en blanco, con renglones, línea roja y el sello «Fichero vacío».
- **Libro que no abre:** una ficha con el sello «No se pudo abrir» y el detalle técnico a máquina.

## 7 ter. La espina: el pez (elegida por Juan el 2026-12-18)

Prototipo de referencia: `diseno/prototipos/espina/a-pez.html` (con `comun.js` y `comun.css`). Se descartaron *el canto* y *la lámina* (mismo directorio), aunque de la lámina se toma el modo «Leer». Especificación funcional: `docs/especificacion.md` §8.3, «2.3 C». Esta sección define el aspecto y el método de acomodo para que la construcción sea fiel.

### Vista del libro entero

- **Siempre horizontal.** En el teléfono vertical, la espina se dibuja girada 90° y aparece el sello «Gira el teléfono».
- **Barra:** «‹ Cajón» · título en cursiva · interruptor «Lista | Espina» (Espina activa). Con un capítulo abierto se añade «← Todo el libro».
- **Cabeza = el cuaderno del libro:** una ficha apilada (dos fichas detrás), con «Cuaderno del libro» a máquina, la línea roja y las 2 (teléfono) o 3 (tablet) entradas más recientes con su fecha. A su derecha, el **opérculo**: una curva de tinta de donde nace la espina.
- **Espina:** firme (tinta, 2,6–3,4 px) hasta «estás aquí»; punteada (tenue) en lo que falta. Termina en una **cola** abierta y punteada.
- **Vértebras:** una muesca en cada frontera de capítulo; el largo de cada capítulo es proporcional a su extensión. El número romano va debajo si cabe. Toda la vértebra es una zona que se toca para abrir el capítulo.
- **Una barra por cada nota** (Juan, 2026-12-21: que no parezcan bailar y que no se acumulen varias en una). Líneas rectas y finas (1,5 px en el teléfono, 2 en la tablet) de puntas redondeadas, todas del mismo largo (23 y 34 px), del color de la marca, un poco oscurecido para que se vean aun tan delgadas (65 % del color y 35 % de su trazo legible); las notas al margen, de tinta. Se alternan arriba y abajo **por su orden en el libro**, nunca por el sitio que ocupan en pantalla: al acercar se separan, pero ninguna cambia de lado. Las que comparten lugar van una junto a otra, centradas en su pasaje (4,4 o 6,4 px entre una y otra). Si un capítulo tiene tantas que invadiría a los vecinos, se afinan todas por igual, hasta 2 px. El estilo del trazo se ve al abrir el capítulo.
- **Fichitas** (subrayado con nota, nota al margen, marcador con nota): en carriles (1 por lado en el teléfono, 2 en la tablet), del mismo lado que su barra mientras quepan, y unidas a ella con un hilo fino. Las que chocan se reparten a los dos lados de su marca, y el hilo llega al punto más cercano de la ficha. La nota al margen lleva un círculo hueco en la espina y una barrita de tinta en la ficha. Las que no caben se resumen en una ficha apilada **«más notas», sin número**, que abre el capítulo.
- **Lo escrito a mano** (Juan, 2026-12-22) se reconoce por la letra, no por una etiqueta. Su barra termina en una **gota de tinta** y su fichita enseña el **comienzo de lo escrito**: la app busca la letra en la hoja, sin contar renglones ni márgenes impresos, y recorta ahí. La tinta va directa sobre el cartón y de noche se aclara; lo que no cabe se desvanece, nunca se corta a mitad de renglón. Si la nota tiene texto y tinta, de lejos se lee el texto y al acercar aparecen los dos. La cabeza hace lo mismo con el cuaderno a mano. Si la imagen no está en ese dispositivo, dice «Escrita a mano».
- **Marcadores** = cintas rojas que cuelgan de la espina.
- **Acercar (hasta ×12)** estira la espina, no la letra: las barras juntas se separan, las fichitas crecen para mostrar más texto y «más notas» se va quedando sin nada que esconder.
- **Nota de capítulo** = pestaña de cartón colgada bajo su vértebra, del ancho de la vértebra.
- **«Estás aquí»** = raya roja y sello girado.
- **Libro sin marcas:** el mismo pez, casi todo punteado, con «La espina crece con lo que subrayes» en cursiva.

### El capítulo abierto (lo que más importa)

Juan subraya pasajes **largos**, y un capítulo puede tener 40 marcas. Por eso el capítulo abierto **no se limita a la pantalla**: es un lienzo que crece hacia los lados y hacia arriba y abajo lo que haga falta, y se recorre arrastrando en los dos ejes, como un PDF. Cinco piezas:

1. **Tramos en la espina.** Cada subrayado se dibuja sobre la espina de donde empieza a donde termina (`ancla.fraccion` y el final del rango; si el modelo no guarda el final, se estima por el largo de la cita). Los que se pisan van en **pistas** paralelas, alternando arriba y abajo, separadas 4–5 px. Así se ve cuánto abarca cada uno.
2. **Fichas con comienzo y final.** Ancho fijo (172 px en el teléfono, 218 px en la tablet) y alto según su texto. Si la cita pasa de ~130/170 caracteres, se muestra **el comienzo … el final**, cortando en palabras completas (55 % y 42 % del máximo). La cita va marcada con su color y estilo, igual que en el libro; la nota, debajo, tras una línea discontinua. Marcador: «Esquina doblada» y su nota. Al margen: «Al margen» y la nota con barrita de tinta. **A mano:** la letra recortada de la primera página; si hay más, asoma el borde de otra hoja, sin número. Desplegada, muestra todas las páginas con su propio papel, también de noche.
3. **Acomodo por perfil («skyline»).** Es el método para aprovechar el espacio:
   1. Se **mide** cada ficha ya escrita (alto real del DOM, no estimado).
   2. **Escala horizontal:** `filasPorLado = max(2, ⌊(alto visible / 2 − 60) / alto medio de ficha⌋)`; el ancho útil es el mayor entre la pantalla y `⌈n / (2 · filasPorLado)⌉ · (ancho de ficha + separación) · 1,15`. Así el capítulo se estira lo justo.
   3. Cada lado de la espina (arriba y abajo) se llena por **hileras**. En una hilera, las fichas que chocan forman un grupo que se centra en el promedio de sus pasajes: unas se corren a la izquierda y otras a la derecha. Hay media ficha libre en cada punta de la espina para que la primera no empuje a las demás.
   4. Las fichas se colocan **en el orden del libro** (por el centro de su tramo). Para cada una se prueban todas las hileras de los dos lados y una nueva. `coste = altura + 0,15 · desvío + 1,4 · inclinación`, donde la inclinación es lo que la línea se aparta de la vertical: hasta casi media ficha de desvío, nada. Gana el menor coste. Al final, cada hilera baja hacia la espina hasta apoyarse en la de debajo, dejando 28/44 px de aire junto a la espina para que se vean las líneas.
   5. El lienzo mide lo que ocupe el perfil más alto de cada lado, más márgenes (nunca menos que la pantalla). La espina queda donde termina el perfil de arriba.
   6. Los parámetros (pesos, separación 8/10 px, aire junto a la espina) viven juntos en una constante documentada, para ajustarlos con el uso.
   - El resultado: las fichas se apilan cerca de su pasaje y crecen hacia afuera; ninguna se monta sobre otra; un capítulo denso se vuelve alto en vez de ilegible.
4. **Hilos.** De cada tramo a su ficha, una curva suave, casi recta, hasta el punto más cercano del borde de la ficha: su inclinación depende de cuánto se haya apartado, y puede ir a la izquierda o a la derecha. Fina, del color oscurecido de la marca, al 70 % de opacidad.
5. **Navegación libre.** Como un mapa, también en el libro entero: un dedo arrastra (y sigue un poco por inercia) y **dos dedos acercan y alejan** alrededor del punto que tocan. En el capítulo, desde verlo entero hasta el 250 %. En el PC: arrastrar, rueda, Ctrl + rueda y las teclas +, − y 0. Doble toque en el papel del capítulo: verlo entero o volver al tamaño de lectura. Sin botones de acercar. Con el capítulo alejado, la ficha que se abre conserva su tamaño de lectura. Al volver al libro, sigue donde estaba. Al abrir, la vista se centra en la espina, a la altura de la primera ficha. Arriba quedan fijos «Todo el libro» (una miniatura con el capítulo resaltado, que vuelve al libro entero) y el interruptor **«Espina | Leer»**.

**Tocar una ficha la despliega en su sitio** (no salta todavía): se agranda (hasta 460 px), muestra la cita completa y la nota, lleva borde y sombra dura de tinta, y el resto se atenúa al 35 %. Si se sale de la vista, el lienzo se corre para mostrarla entera. Abajo: «Cerrar» e **«Ir al pasaje»**, que da el salto con «← Volver a donde ibas». Tocar fuera la cierra.

**«Leer»**: el capítulo como relato, en una sola columna centrada (máximo 640 px): el título, la nota del capítulo y, en orden, cada marca **completa**, con su página dentro del capítulo al margen; lo escrito a mano aparece entero bajo su cita. Tocar una entrada da el salto. Es el índice de *la lámina*.

### Cifras

Registrar no es mostrar: no hay contadores, totales ni porcentajes. Las únicas cifras son de lugar: el número del capítulo y la página dentro del capítulo en «Leer».

## 8. Exploraciones para fases futuras

Ideas del usuario, prototipadas y registradas en la especificación (§2.2.1). Se diseñarán en detalle cuando sus interacciones estén especificadas.

| Idea | Prototipo | En pocas palabras |
|---|---|---|
| **El cajón** (Fase 2) | `d-notas.html` | Biblioteca de notas. Al entrar, «una nota te encontró»: una ficha al azar, con cuándo, dónde y en qué dispositivo la escribiste. Debajo, el fichero con filtro por libro |
| **La regla del pie y la espina de pescado** (Fase 2) | `d-notas.html` | El pie del lector es una regla con marcas cada 10 %: notas como cuadritos encima y subrayados como rayitas finas debajo. Al tocarla se abre una hoja con el libro como espina, los capítulos como vértebras, «Estás aquí» y cada nota como una espina con su fichita |
| **Hojear** | `h-hojear.html` | Alejar con dos dedos (o Ctrl + rueda) para recorrer el libro como una tira de páginas reducidas al 55 %. Los capítulos son pestañas que se quedan arriba; a la derecha, una regla del libro entero con capítulos, notas y «dónde estabas», que se arrastra. Tocar un párrafo ofrece «Leer desde aquí» o «Volver». Hojear no mueve la posición |
| **El registro** (descartado) | `e-historia.html` | La historia de lectura por años, como la tarjeta de préstamo de un libro de biblioteca. Cada año es una ficha de 12 meses; cada libro, un renglón con una franja de su color; las rayitas son notas; los terminados llevan sello. Con una miniatura «Tu año» en la biblioteca |
| **La historia lectora** (aprobada, 2026-12-24) | `i-historia-espina.html` | Todos los libros en una sola espina, con el tiempo en lugar de las páginas: portadas encima, lo escrito debajo. Tocar una portada abre la espina de ese libro. Sustituye a «El registro». Detalle en `docs/historia-lectora.md` |

Las tres direcciones que se consideraron al principio siguen en `a-rubrica.html`, `b-lampara.html` y `c-ficha.html`.

## 9. Archivos

| Archivo | Qué contiene |
|---|---|
| `app/src/tema.ts` | Temas, derivación de tokens, preferencia y aplicación |
| `app/src/tema-color.ts` | Mezcla en OKLab, luminancia, contraste y corrección de contraste |
| `app/src/tema-libro.ts` | CSS del interior del libro |
| `app/src/fuentes.ts` | Fuentes empaquetadas y su declaración para el libro |
| `app/src/ficha.ts` | Signatura |
| `app/src/tipografia.ts`, `app/src/catalogo-fuentes.ts`, `app/src/pantalla-pagina.ts` | Panel «Aa»: preferencias, letras y panel |
| `app/src/styles.css` | Toda la interfaz |
| `app/src/tema.test.ts`, `app/e2e/tema.spec.ts` | Pruebas |
| `diseno/prototipos/` | Prototipos HTML |

## 10. Revisión visual del 2026-12-21

Recorrido de la app con la navegación, el cajón, la espina y la lupa de Codex (v0.4.2), en teléfono vertical, tablet horizontal y PC. Página con antes y después: `diseno/prototipos/revision/index.html`. Decisiones de Juan:

| Mejora | Decisión | Estado |
|---|---|---|
| 1 · El cajón muestra notas, no controles (sobre la propuesta 8 de `docs/ux/auditoria-experiencia.md`) | Aprobada | Hecha |
| 2 · En bandera por defecto en pantallas estrechas | **No** | — |
| 3 · Barras, regla del pie y esquina doblada | Aprobada | Hecha |
| 4 · Pestañas de cartón, sello de Drive y «+» | Aprobada | Hecha |
| 5 · Espina: aletas en abanico | Juan la amplió el 2026-12-21: acercar y alejar, y líneas a ambos lados. El abanico se cambió por una barra quieta por nota | Hecha (§7 ter) |
| 6 · La lupa con los colores de la casa | Sin decidir | — |
| 7 · La sorpresa diaria en LIBROS | Hay que especificarla mejor | Especificada (§8.3 «D ter») y hecha el 2026-12-21; falta que Juan la vea |

### Cómo quedó

- **Cajón del libro.** Cabecera de ficha: «Notas» a máquina, el título en cursiva **sin el total de marcas**, «Lista \| Espina» y la ✕ con 48 px de zona de toque. Debajo, la búsqueda como un renglón (Newsreader cursiva) y el botón **«Filtrar»**, que abre una ficha con sombra dura con *Qué* (subrayados, notas, marcadores, cuaderno), *Color* y *Orden*. Con un filtro puesto, «Filtrar» queda en negativo con un punto rojo, y los filtros aparecen como etiquetas con ✕ que los quitan de un toque. «+ Nota del capítulo» y «+ Cuaderno» van al pie de la hoja, fijos. El cajón se abre en el capítulo donde vas, marcado con «donde vas». Fichas: la cita en cursiva y el color en la barra de la izquierda.
- **Barras.** «Aa» en la letra del libro en lugar del engranaje. Las flechas del pie, sin caja.
- **Regla del pie.** Línea con marcas cada 10 %; arriba, cuadritos para lo que tiene texto tuyo (relleno del color si es subrayado con nota, hueco si es al margen o de capítulo) y una cinta roja para los marcadores; abajo, rayitas finas de su color para los subrayados sin nota; lo leído en rojo hasta una aguja roja. El texto del pie se queda («21 % · Capítulo VII», propuesta 15).
- **Esquina doblada.** Sin doblar, una diagonal tenue de 18 px. Doblada, una solapa de 30 px en cartulina hundida, con la mesa asomando detrás y una sombra dura de tinta.
- **Biblioteca.** LIBROS · NOTAS como pestañas de cartón (la activa unida a la ficha; las otras detrás). «Leyendo ahora» y «Biblioteca» pasan a rótulos. El sello de Drive es pequeño y girado: «Al día ✓» sin borde; «Sincronizando» discontinuo en azul; «Sin conexión» discontinuo tenue; «Revisar» en rojo, el único que pide atención. El «+» es más pequeño y sin rojo. Cada libro dice el capítulo donde vas en lugar del porcentaje («Empezado» si un progreso viejo no lo guardó).

## 11. Lo escrito a mano en la espina (propuesta, 2026-12-23)

En la vista general, tres símbolos en lugar de recortes: **un lápiz inclinado, solo su borde y sin relleno, dice «a mano», y lo que lo rodea dice dónde** (solo, suelta; en una ficha con pestaña, del capítulo; calado en un libro abierto, del libro). Al principio era una gota de tinta; Juan pidió el lápiz el 2026-12-24. De la espina hacia fuera, cada cosa tiene su franja: barra, símbolo, rótulo y ficha. En el capítulo, las flechas de anterior y siguiente abrazan «Todo el libro». Dibujos, medidas y prototipo: `docs/espina-simbolos/README.md`. Falta que Juan la vea.

## El águila de «Leyendo ahora» (Juan, 2026-12-23)

- Llega volando, se posa en la esquina de la primera ficha y se va; queda su piedra. Se ve una vez al entrar a «Libros», nunca al leer. Dura unos 15 segundos.
- **Motor:** `app/src/secuencia.ts` es una copia sin cambios de `secuencias/web/secuencia.ts` de Las notas. Se arregla allá y se vuelve a copiar. `app/src/aguila.ts` solo decide cuándo vuela y dónde se posa.
- **Imágenes:** 78 PNG de `Aguila-78-PNG.zip`, hecha por Juan con su herramienta de videos. De 1024 × 1024 se redujeron a su cuadrícula real (un tercio), sin perder nada, y se recortaron a 336 × 224 con la esquina en (168, 194). Se prepararon con `secuencias/preparar.mjs --fps 5 --una-vez --quieta 27 --medida 336x224`.
- No recibe toques. Se esconde si la ficha no está a la vista, y con las animaciones apagadas se ve posada y quieta.

## Al abrir la app: el libro de las mariposas (Juan, 2026-12-23)

- Un libro se abre y suelta sus mariposas, unos 4 segundos, sobre el color del papel. Debajo ya se está abriendo el último libro o la biblioteca. Un toque o una tecla la quita (`app/src/entrada.ts`).
- Solo cuando la app arranca desde cero. No sale al volver de Las notas o de la cámara, ni con las animaciones apagadas. El águila espera a que termine.
- **Imágenes:** 23 PNG de `Libro-23-PNG.zip`, hecha por Juan con Codex. De 1024 × 1024 se redujeron a la mitad, su cuadrícula real, y se recortaron a 484 × 314 con el lomo en el centro. Se prepararon con `--fps 6 --una-vez --quieta 23 --medida 484x314`.
- Las pruebas la apagan con `mi-lector.entrada` = `no` en `localStorage` (`playwright.config.ts`); la suya es `entrada.spec.ts`.

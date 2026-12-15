# MI lector — Sistema de diseño

> Versión 1 · 2026-12-14 · Dirección elegida con el usuario: **«Ficha»**, paleta **Manila** (claro y oscuro).
> Prototipos en `diseno/prototipos/` (se ven con la configuración `prototipos` de `.claude/launch.json`, en `http://localhost:4310/`).

## 1. La idea

MI lector es **el fichero de una biblioteca**. Cada libro es una ficha de cartulina, con renglones, la línea roja del encabezado y los datos escritos a máquina; el estado se marca con sello. La huella SHA-256 que identifica el libro se convierte en su **signatura** («a3f9·c21e»).

Encaja con lo que es el producto: un sistema de notas. Una nota también es una ficha.

### La regla de los dos mundos

| | **El archivo** (afuera) | **La página** (adentro) |
|---|---|---|
| Qué es | Biblioteca, barras, paneles, ajustes y, más adelante, el cajón de notas y el registro | El texto del libro |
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
- «Quitar» va discreto en la esquina; al primer toque se vuelve un sello de advertencia.

## 6. Claude y los colores del usuario

- **Lo de Claude nunca usa colores de la paleta**, ni del tema ni del usuario. Se distingue por **forma**: trazo punteado o discontinuo en `--claude`, un asterisco dibujado (seis rayos, no un emoji) y la palabra «Claude». Vale para sus notas, sus marcas en el texto, su ficha en el cajón y sus espinas en el mapa.
- **Los subrayados del usuario** son suyos y libres. Se pintan translúcidos, con su color al `--fuerza-marca` sobre el papel, sin cambiar el color del texto. Así cualquier color se lee en claro y en oscuro, y el tema nunca choca con ellos.

### Subrayar y anotar (entrega 2.1)

- **Dónde:** la barra de selección y el globo de la nota son **hojas fijas abajo**, pegadas encima del pie (`--alto-pie`), porque en Android el menú del sistema (Copiar, Compartir) sale encima de la selección. Suben con una animación corta, que se desactiva si el dispositivo pide menos movimiento.
- **Colores:** cuadritos de tinta, como tampones, con un borde del mismo color algo oscurecido. El elegido lleva un marco de tinta. El «+» (selector amplio de color) va con borde discontinuo.
- **Estilos:** cada botón muestra cómo queda la marca («Fondo» resaltado, «Línea» subrayada, «Ondulado» con onda), en Newsreader y con el color de la nota.
- **El globo es una ficha:** un encabezado «Tu nota» con la línea roja debajo, la cita entre comillas angulares y marcada con el mismo estilo que en el libro, y la nota escrita **sobre los renglones** de la ficha. El editor usa los mismos renglones: se escribe en la ficha. Las acciones (color, estilo, borrar) van al pie, tras una línea discontinua. «Borrar» se vuelve sello al primer toque y «✕» va en la esquina.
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

## 8. Exploraciones para fases futuras

Ideas del usuario, prototipadas y registradas en la especificación (§2.2.1). Se diseñarán en detalle cuando sus interacciones estén especificadas.

| Idea | Prototipo | En pocas palabras |
|---|---|---|
| **El cajón** (Fase 2) | `d-notas.html` | Biblioteca de notas. Al entrar, «una nota te encontró»: una ficha al azar, con cuándo, dónde y en qué dispositivo la escribiste. Debajo, el fichero con filtro por libro |
| **La regla del pie y la espina de pescado** (Fase 2) | `d-notas.html` | El pie del lector es una regla con marcas cada 10 %: notas como cuadritos encima y subrayados como rayitas finas debajo. Al tocarla se abre una hoja con el libro como espina, los capítulos como vértebras, «Estás aquí» y cada nota como una espina con su fichita |
| **Hojear** | `h-hojear.html` | Alejar con dos dedos (o Ctrl + rueda) para recorrer el libro como una tira de páginas reducidas al 55 %. Los capítulos son pestañas que se quedan arriba; a la derecha, una regla del libro entero con capítulos, notas y «dónde estabas», que se arrastra. Tocar un párrafo ofrece «Leer desde aquí» o «Volver». Hojear no mueve la posición |
| **El registro** | `e-historia.html` | La historia de lectura por años, como la tarjeta de préstamo de un libro de biblioteca. Cada año es una ficha de 12 meses; cada libro, un renglón con una franja de su color; las rayitas son notas; los terminados llevan sello. Con una miniatura «Tu año» en la biblioteca |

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

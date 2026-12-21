# MI lector — Especificación inicial

> Versión 0.1 · 2026-12-13 · Documento vivo: lo marcado como **[en discusión]** todavía no está decidido.

## 0. Visión

MI lector es un lector de EPUB personal, para Android y PC (Windows). **El lector es el medio; el producto es el sistema de notas**: un conjunto de herramientas de anotación superior, compartido entre todos los dispositivos sin perder nunca nada.

El segundo pilar es **Claude como asistente de lectura**, a través de un servidor MCP: Claude genera notas a partir de consultas (una palabra, un concepto, un hecho histórico), sin spoilers y gastando poco contexto. Más adelante, también construye grafos de personajes.

La conversación con Claude ocurre en Claude (escritorio o móvil), no dentro de la app. La app y Claude se comunican a través de los datos compartidos en el Drive.

## 1. Principios

1. **Ninguna nota se pierde.** La sincronización combina nota a nota; nunca sobrescribe un archivo entero con otro.
2. **Offline-first.** Todo funciona sin conexión y se sincroniza después. La copia local vive en **IndexedDB**, la base de datos interna del navegador de la app (decidido el 2026-12-13, en lugar de SQLite: no añade plugins nativos y ya está probada).
3. **Google Drive es la copia maestra.** La copia local de cada dispositivo se puede reconstruir desde el Drive.
4. **Sin spoilers.** Claude nunca ve ni revela texto posterior a donde está el usuario (§3.3).
5. **Contexto mínimo.** Las herramientas de Claude devuelven fragmentos pequeños, no capítulos enteros.
6. **Todo gratis** en uso personal.

## 2. Sistema de notas

### 2.1 Alcance base (ideas del usuario)

- **Paleta amplia de colores**, con un selector completo.
- **Paleta del libro:** unos 5 colores guardados por libro, para tenerlos a mano. Se pueden usar más colores cuando se quiera.
- **Subrayar** un fragmento y, al **tocar el subrayado**, ver su nota.
- **Notas compartidas** entre todos los dispositivos (§5).

**Criterio rector (decidido el 2026-12-13):** la app se mantiene simple y flexible, sin moldes. La inteligencia para organizar (agrupar, etiquetar, relacionar) la pone Claude al escribir sus notas, no la app con reglas fijas. El usuario lee de todo (novela, ensayo, historia…), así que las herramientas no se diseñan para un solo género.

### 2.2 Decidido para v1

- **Notas a varias escalas:** subrayado, subrayado con nota, nota al margen (en un punto, sin subrayar), nota de capítulo y **cuaderno del libro** (reflexiones generales).
- **Longitud libre:** nota breve (se muestra como globo al tocar) o larga (ficha en Markdown).
- **Etiquetas libres**, sin catálogo fijo. Claude las pone con criterio al crear sus notas (ver §3.4); el usuario puede añadir las suyas si quiere.
- **Enlaces sencillos entre notas**, también entre libros: una nota puede apuntar a otra.
- **Sección de visualización de notas:** todas las notas de un libro, o de toda la biblioteca, con filtros simples: libro, autor (yo / Claude) y etiqueta.
- **Notas de Claude** distinguibles a simple vista (§3.4).
- Todo vive en la app; exportar se verá más adelante.

### 2.2.1 Ideas para la Fase 2, en exploración (2026-12-14)

Vienen del trabajo de diseño (dirección visual «Ficha», ver `docs/diseno.md`). Están en prototipo y no son rígidas, pero ya fijan requisitos de datos.

- **El cajón:** una sección aparte, biblioteca de todas las notas. Al entrar, *una nota te encuentra*: se muestra una al azar con su contexto («pág. 112, la escribiste hace dos años en la tablet»). Debajo hay un fichero filtrable por libro. El azar tiene criterio: prefiere notas viejas o que hace tiempo no se ven, y no repite la última. **Un subrayado solo, sin comentario, es una nota completa** (Juan, 2026-12-18): en muchas épocas subrayaba sin tiempo para comentar, y esos subrayados valen tanto como las reflexiones. Entran en la sorpresa, en el fichero, en el cajón del libro y en la espina; la cita es su contenido.
- **Mapa de notas en espina de pescado** (sustituye a «mapa sobre la barra de progreso» de §2.4). Al tocar la barra del pie se abre una hoja con el libro como espina, los capítulos como vértebras y cada nota como una espina que termina en una fichita. **Incluye todos los subrayados, también los que no tienen nota**: el usuario subraya mucho sin anotar.

- **El registro:** la historia de lectura por años, que «se va rellenando con los años». Cada año es una ficha con 12 meses; cada libro, un renglón con una franja del color de su portada desde el día en que se empezó hasta el último día leído, con rayitas para sus notas y subrayados en la fecha en que se hicieron. Lleva sellos de «Terminado», los libros dejados se ven desvaídos y los abiertos se desvanecen hacia «hoy». Totales: libros, notas, subrayados, terminados y el mes más lector. Habrá una miniatura «Tu año» en la biblioteca.
- **La regla del pie del lector:** una barra con marcas cada 10 %, las notas como cuadritos y los subrayados como rayitas. Al tocarla se abre la espina de pescado.

Requisitos de datos que imponen:
1. **`creadoEn` es inmutable.** No cambia al editar, ni al sincronizar, ni cuando el usuario «se queda» una nota de Claude (§3.4, punto 11). El usuario tiene más ideas que dependen del momento en que se hizo cada nota.
2. **El ancla guarda también `fraccion`** (de 0 a 1, la posición dentro del libro), para dibujar el mapa sin abrir el libro. La sigue mandando el `cfi`; la fracción es un dato de apoyo.
3. **`vistaEn` local por nota** (cuándo se mostró por última vez en el cajón). Vive solo en el dispositivo, en una tabla aparte, y no se sincroniza.
4. **Días de lectura** (tabla `lecturas`, **ya se guarda desde la v0.2.1**): por libro, día local y dispositivo, el tramo leído (`desdeFraccion`–`hastaFraccion`) y los minutos aproximados (las pausas de más de 5 minutos no cuentan). Lo que no se registra el día que pasa no se puede recuperar, por eso se empezó antes que la pantalla. Al quitar un libro, sus días se conservan. Se sincroniza como `lecturas/{dispositivoId}.json` (cada dispositivo aporta sus días).
5. **Inicio y terminado se deducen** de los días: el primero leído es el inicio; «terminado» será el día en que se llegó al final, **confirmado por el usuario** (llegar al final hojeando no cuenta, por la misma razón que en §3.3). «Dejado» se deduce (sin leer en varios meses).
6. **Color de cada libro** (`Libro.color`): el dominante de la portada al añadirlo o, sin portada, uno estable derivado del `libroId`.
7. Para decir «en la tablet», cada dispositivo publica su nombre en `dispositivos/{dispositivoId}.json` (§5).

### 2.3 Descartado por ahora

| Idea | Motivo |
|---|---|
| Significado fijo por color y plantillas de paleta | Complejidad que no se quiere en la app; el color es libre |
| Glosario automático y tarjetas de repaso | Las consultas a Claude son impredecibles; en su lugar, Claude agrupa con etiquetas |
| Vincular notas a personajes y lugares (entidades) | Complejidad innecesaria |
| Exportar a Markdown / Obsidian | Más adelante |

### 2.4 Pendiente de discutir

- Estilos de marca (fondo, línea inferior, ondulado).
- Búsqueda de texto dentro de las notas.
- ~~Mapa de notas sobre la barra de progreso.~~ Pasa a §2.2.1 como mapa en espina de pescado.
- Historial de versiones de cada nota.

### 2.5 Modelo de datos de una nota (borrador)

```text
Nota
  id               uuid
  libroId
  autor            yo | claude
  dispositivo      dónde se creó
  tipo             subrayado | nota_margen | nota_capitulo | nota_libro | consulta
  capitulo         título del índice (opcional, en nota_capitulo). El CFI de inicio identifica el capítulo dentro del libro.
  ancla            (vacía en nota_libro)
    cfi            posición exacta EPUB
    fraccion       0 a 1, dónde cae en el libro (para dibujar el mapa, §2.2.1)
    cita           texto subrayado
    prefijo/sufijo unas palabras antes y después, para volver a encontrar el texto
                   si la posición falla (enfoque W3C Web Annotation)
  estilo
    color          hex (libre; las notas de Claude no usan color, ver §3.4)
  contenido        Markdown
  longitud         se deduce del contenido (breve o larga, §8.3): no se guarda
  etiquetas        [ ]  texto libre
  enlaces          [notaId]  (pueden ser de otro libro)
  respondeA        notaId (opcional): convierte notas sueltas en un hilo
  consulta         solo en tipo consulta:
    pregunta       texto libre (puede ir vacío)
    estado         pendiente | respondida
  creadoEn         INMUTABLE: nunca cambia (ni al editar, sincronizar o «quedarse» una nota de Claude)
  actualizadoEn
  version          contador que sube con cada edición
  borrado          sí / no (borrado lógico, para que el borrado se sincronice)

Paleta del libro
  libroId
  colores          [hex]  (unos 5 guardados; se puede usar cualquier otro color)
```

## 3. Claude como asistente de lectura (MCP)

### 3.1 Qué hace

El caso esencial: **una consulta en el momento** que termina en una nota.
- Explicar una palabra o un concepto.
- Detallar un hecho histórico o una referencia cultural.
- Responder una duda sobre lo leído.

El resultado es una **nota breve o larga**, según la situación, anclada al pasaje y marcada como escrita por Claude. Claude es un *generador de notas*.

### 3.2 Flujo de una consulta

1. En la app, el usuario selecciona un texto → **"Consultar a Claude"**. Puede escribir una pregunta o dejarla vacía.
2. La app guarda una **consulta pendiente** (una nota de tipo `consulta`) y se sincroniza al Drive.
3. En Claude, el usuario dice algo como "revisa mi consulta". Claude lee las consultas pendientes, que ya traen la selección y su contexto: no hace falta copiar ni pegar nada.
4. Claude responde en el chat y crea la nota anclada al pasaje.
5. La nota aparece en la app, en todos los dispositivos.

### 3.3 Reglas

- **Sin spoilers:** el servidor MCP corta todo texto en el **límite de lectura**: el pasaje consultado o, si la consulta empieza en Claude, la **posición actual** del lector. *(Cambiado el 2026-12-13: se descartó la «posición máxima alcanzada», porque hojear un capítulo adelantado la movería y abriría la puerta a spoilers meses después.)* Además, las instrucciones de las herramientas prohíben a Claude revelar trama futura que conozca por su cuenta, por ejemplo de libros famosos.
- **Poco contexto:** cada llamada devuelve como máximo un pasaje (la selección + su párrafo, con un límite de caracteres). Las notas se listan en formato compacto.
- **Autoría visible:** toda nota de Claude lleva `autor = claude` y se distingue en la app.

### 3.4 Cómo interactuamos: el contrato (decidido el 2026-12-13)

**Idea central:** la app es el lugar de las notas, Claude es el lugar de la conversación, y **la nota es lo que queda**.

**Desde la app (usuario → Claude)**
1. **Un solo gesto:** seleccionar → "Consultar a Claude", con una pregunta en texto libre opcional. Sin menús de tipos de consulta: Claude interpreta qué hace falta (definición, contexto histórico, explicación…).
2. **Responder a una nota de Claude** ("profundiza", "no entendí", "¿y esto qué tiene que ver con…?") crea una nueva consulta enlazada con `respondeA`. Así cada pasaje puede tener un **hilo** de notas.
3. Un **aviso** en la app cuando llegan notas nuevas de Claude con la sincronización.

**Desde Claude (Claude → app)**
4. También se puede empezar en Claude sin pasar por la app ("¿qué significa X en lo que estoy leyendo?"). Claude usa `estado_lectura` y `buscar_en_libro` para ubicarse.
5. **Notas autocontenidas:** la nota se entiende sola, sin el chat. Nada de "como te dije antes".
6. **Longitud según la consulta:** una palabra → nota breve; un contexto histórico → nota larga. Si el usuario pide una longitud, manda la del usuario.
7. **Etiquetas con criterio, sin molde:** antes de etiquetar, Claude consulta las etiquetas que ya existen (`listar_etiquetas`) y reutiliza las que encajen; solo crea una nueva si ninguna sirve. Pone 1 o 2 por nota (por ejemplo `vocabulario`, `contexto histórico`, `referencia`). Las agrupaciones emergen del uso, no de un catálogo fijo.
8. **Enlaces cuando aporten:** si Claude nota una conexión clara con otra nota (también de otro libro), la enlaza y lo dice en la nota.

**Reglas de confianza**
9. **Claude nunca modifica ni borra notas del usuario.** Solo crea las suyas y puede editar las suyas. Para comentar una nota del usuario, crea una respuesta (`respondeA`).
10. **Las notas de Claude se distinguen a simple vista:** un estilo propio (por ejemplo, un borde punteado y un pequeño icono), sin gastar colores de la paleta del usuario.
11. El usuario puede editar o borrar cualquier nota de Claude, y "quedársela": al editarla pasa a ser suya.

### 3.5 Herramientas (borrador, pocas y simples)

| Herramienta | Qué hace |
|---|---|
| `estado_lectura` | Libro actual, capítulo, posición y consultas pendientes |
| `consultas_pendientes` | Lista las consultas con su selección, su contexto y el hilo si lo hay |
| `leer_pasaje` | Texto alrededor de un ancla, con límite de tamaño y nunca más allá de lo leído |
| `buscar_en_libro` | Busca un término en lo ya leído y devuelve fragmentos cortos |
| `listar_notas` | Notas de un libro o de la biblioteca, con filtros (etiqueta, autor), en formato compacto |
| `listar_etiquetas` | Etiquetas existentes y cuántas notas tiene cada una |
| `crear_nota` | Crea una nota de Claude anclada a un pasaje (o como respuesta a otra); si responde a una consulta, la marca como respondida |
| `editar_nota` | Edita una nota **de Claude** (nunca una del usuario) |
| `obtener_grafo` | El grafo del libro en formato texto compacto (v2) |
| `tramo_nuevo` | Nombres candidatos del tramo no procesado, con 2 o 3 frases cada uno (v2, §4.3) |
| `actualizar_grafo` | Aplica los cambios de Claude dentro de los límites; el servidor rechaza lo que los exceda (v2) |

### 3.6 Dónde corre el servidor MCP [en discusión]

- **Opción A — local en el PC:** fácil y gratis, pero solo sirve desde Claude en el PC.
- **Opción B — remoto** (por ejemplo, Cloudflare Workers, con plan gratuito): se añade como conector personalizado y funciona también desde Claude en el móvil.
- En ambos casos usa **el mismo proyecto de Google Cloud** que la app, porque solo así puede leer la carpeta oculta `appDataFolder`.
- Propuesta: empezar con A y pasar a B cuando el flujo esté probado.

## 4. Grafo de personajes (v2) — decidido el 2026-12-13

### 4.1 Para qué sirve

1. **Para el usuario:** ver quién es quién y cómo se relacionan.
2. **Para Claude:** es la **memoria compacta del libro**. Antes de responder una consulta, Claude lee el grafo (unos cientos de palabras) en vez de buscar en el texto. Como solo contiene lo ya leído, es **sin spoilers por construcción**.

El grafo es independiente de las notas: no se vinculan notas a personajes (§2.3).

### 4.2 Principio rector: curado, simple y elemental

El grafo **no debe crecer sin control**. Cada dato que entra tiene que ganarse su sitio.

1. **Solo personajes y grupos.** Sin lugares.
2. **Solo lo relevante.** Criterio: "¿le importará al lector recordarlo dentro de 50 páginas?". Las apariciones de paso no entran.
3. **Solo hechos explícitos** del texto leído. Nada de suposiciones ni de conocimiento externo sobre el libro.
4. **Se reescribe, no se acumula.** Si una relación o una descripción cambia, se reemplaza. No se guarda historial.
5. **Un personaje = un nodo**, con sus alias (apodos, apellidos, diminutivos), para evitar duplicados.
6. **Límites.** Son valores iniciales, para ir afinando:
   - descripción de un nodo: ≤ 120 caracteres (una línea);
   - tipo de relación: ≤ 40 caracteres;
   - por actualización: ≤ 5 nodos nuevos y ≤ 10 cambios en total;
   - tamaño orientativo: 40 nodos. Al superarlo, Claude primero fusiona o retira sus nodos menos relevantes, y solo después añade.

### 4.3 Cómo se actualiza (manual)

Reutiliza el mecanismo de las consultas (§3.2):

1. **El usuario lo pide:** botón "Actualizar grafo" en la app, o en Claude "actualiza el grafo".
2. **El servidor MCP prepara el tramo nuevo**, sin IA y con presupuesto fijo:
   - texto desde la última actualización hasta la **posición actual** (si la posición actual está antes de lo ya procesado, no hay tramo nuevo);
   - nombres propios (palabras con mayúscula a mitad de frase);
   - solo los que tienen ≥ 2 menciones o ya están en el grafo (por nombre o alias);
   - como máximo 15 nombres, por frecuencia;
   - 2 o 3 frases por nombre, de ≤ 200 caracteres cada una.

   **El texto completo nunca llega a Claude** en una actualización. El tamaño de lo que lee no depende de lo largo del capítulo.
3. **Claude** lee el grafo actual y los candidatos, y aplica los cambios dentro de los límites de §4.2.
4. **La app muestra un resumen** ("Claude añadió 3 personajes y 2 relaciones") con **Deshacer**, que revierte la actualización completa.
5. **El usuario edita libremente.** Claude nunca modifica ni borra nodos o relaciones creados por el usuario: solo añade, o edita los suyos.

Se guarda "grafo actualizado hasta la posición X", para que la siguiente vez solo se procese lo nuevo.

### 4.4 Modelo de datos

```text
Nodo
  id, libroId
  tipo             persona | grupo
  nombre
  alias            [ ]
  descripcion      ≤ 120 caracteres
  desde            posición del libro donde aparece
  autor            yo | claude
  actualizacionId  para Deshacer (solo nodos de Claude)
  actualizadoEn, version, borrado

Relacion
  id, libroId
  de, a            nodoId
  tipo             texto libre ≤ 40 caracteres ("hermana", "le debe dinero")
  desde
  autor, actualizacionId, actualizadoEn, version, borrado

EstadoGrafo
  libroId
  actualizadoHasta posición
  ultimaActualizacion  { id, fecha, resumen }
```

Archivos: `grafo/{libroId}/{dispositivoId}.json`, con la misma regla de §5 (cada uno escribe el suyo; Claude escribe `grafo/{libroId}/claude.json`).

### 4.5 En la app

- **Móvil:** ver el grafo (zoom con los dedos, tocar un nodo para ver su ficha y sus relaciones) y editar mediante formularios.
- **PC:** además, mover nodos. La edición visual "tipo draw.io" queda para más adelante.
- Los nodos y relaciones de Claude se distinguen igual que sus notas (borde punteado).
- Tecnología candidata: Cytoscape.js (disposición automática y gestos táctiles).

## 5. Sincronización (resumen)

- Los EPUB van en `MI lector/Libros/`; los datos van como JSON en `appDataFolder`.
- **Cada dispositivo escribe solo en su propio archivo** (`notas/{libroId}/{dispositivoId}.json`). Todos leen todos y combinan por `id` de nota; si una nota se editó en dos sitios, gana la `version` más alta y la otra queda en el historial.
- **El servidor MCP de Claude es un "dispositivo" más**, con su propio archivo, así que nunca entra en conflicto con la app.
- Archivos en `appDataFolder`: `biblioteca/{dispositivoId}.json`, `progreso/{dispositivoId}.json`, `lecturas/{dispositivoId}.json`, `dispositivos/{dispositivoId}.json`, `notas/{libroId}/{dispositivoId}.json` (y `claude.json`), `paletas/{dispositivoId}.json`, `grafo/{libroId}/…`. Todos llevan `schemaVersion`, `dispositivoId` y `escritoEn`.
- En local, IndexedDB guarda: `libros`, `archivos` (el EPUB, aparte para no cargarlo al listar), `progreso`, `lecturas`, `notas`, `paletas`, `grafo` y `datos` (clave → valor: dispositivo, sesión de Google, ajustes, estado de sincronización).
- Esquema completo y escenarios paso a paso: pestañas **6. Base de datos** y **7. Sincronización con el Drive** de `MI lector - esquema.drawio`.
- El progreso de lectura usa otra regla: gana la posición **más reciente** (la última vez que se leyó, en cualquier dispositivo). No gana la más avanzada, por el mismo motivo que en §3.3: hojear adelante no cuenta como leer.

## 6. Despliegue de nuevas versiones [en discusión]

| Opción | Android | Windows | Coste |
|---|---|---|---|
| **Actualizador propio + GitHub Releases** | La app detecta la versión nueva, descarga el APK y abre el instalador de Android (un toque para confirmar) | El actualizador de Tauri instala la versión firmada | Gratis |
| **Obtainium** | App de código abierto que vigila GitHub Releases e instala las actualizaciones | — | Gratis |
| **Firebase App Distribution** | Aviso de versión nueva e instalación desde la app de Firebase | — | Gratis |
| **Google Play (prueba interna)** | Actualización automática como cualquier app | — | 25 USD, pago único |

Propuesta: GitHub Releases como fuente única, con el actualizador de Tauri en Windows y un aviso dentro de la app en Android.

Requisitos que valen para cualquier opción:
- **Guardar a salvo la clave de firma del APK.** Si se pierde, las actualizaciones dejan de instalarse sobre la versión existente y habría que desinstalar.
- **Versionar el formato de los datos** (`schemaVersion`). Durante un tiempo convivirán dispositivos con versiones distintas de la app: una versión antigua debe conservar los campos que no entiende, y no borrarlos al reescribir.

## 7. Decisiones

Tomadas el 2026-12-13:
- **Tecnología:** Tauri 2 + TypeScript + foliate-js. El MCP también irá en TypeScript, para compartir el paquete `core`.
- **Despliegue:** GitHub Releases + aviso dentro de la app (v1). Ver `docs/publicar-version.md`.
- **Copia local:** IndexedDB.
- **Calidad:** nada se compila ni se publica sin que pase `npm run verificar` (ver `CLAUDE.md`).

Abiertas:
1. Los puntos pendientes de §2.4.
2. MCP local o remoto, y cuándo pasar de uno a otro.

## 8. Hoja de ruta

Criterio: primero lo más incierto, en pequeño; después lo más valioso, sobre bases probadas. Cada fase termina en una versión instalable que pasa por `verificar`.

| Fase | Qué | Versión |
|---|---|---|
| ✅ Base | Lector, actualizaciones, pruebas | v0.1.0 |
| ✅ 0 | **Prueba de riesgo:** iniciar sesión con Google y escribir/leer un JSON en `appDataFolder`, desde la tablet y desde el PC. Si falla en Android, se evalúa Capacitor antes de seguir. *Superada el 13-12-2026: PC y tablet leen y escriben el mismo Drive. Android funciona con Tauri: no hace falta Capacitor* | v0.1.1 |
| ✅ 1 | Biblioteca (varios libros, identificados por hash) y paquete `core` compartido. *Probada en la tablet el 14-12-2026. Desde la v0.2.1 se guardan los días de lectura (§2.2.1) y desde la v0.2.2 la app viste el diseño «Ficha» (`docs/diseno.md`)* | v0.2.2 |
| 2 | **Notas v1 en local** (§2.2), con el modelo preparado para sincronizar. En tres entregas (§8.3) | v0.3 |
| ✅ 3 | Motor de sincronización como lógica pura, con pruebas exhaustivas (sin red). *Hecho por Codex el 15-12-2026* | — |
| 4 | Conectar el Drive como transporte; prueba real PC ↔ tablet. *v0.4.1 publicada el 18-12-2026, con la sincronización robusta (004) y la descarga automática (006). Falta la prueba real con el PC, que aún no tiene instalador* | v0.4 |
| 5 | Claude por MCP, local en el PC | v0.5 |
| 6 | Grafo de personajes | v0.6 |
| Después | MCP remoto, versión de Windows con actualizador, compilación en la nube | — |

### 8.1 Cómo quedó la Fase 0 (técnico)

- **Inicio de sesión:** OAuth 2.0 con PKCE, cliente de tipo «App de escritorio» (el mismo para PC y Android). Rust abre un puerto en `127.0.0.1`, la app abre el navegador del sistema y Google devuelve el código a ese puerto (`src-tauri/src/lib.rs`, `src/retorno-oauth.ts`). En el navegador de desarrollo se usa una ventana emergente.
- **Red:** `fetch` normal del webview; Google responde con CORS para los orígenes de Tauri (`http://tauri.localhost`, `tauri://localhost`), así que no hace falta plugin HTTP.
- **Llaves:** la sesión (accessToken + refreshToken) vive solo en el IndexedDB del dispositivo. «Desconectar» anula el permiso en Google y la borra.
- **Credencial:** `app/.env.local` (fuera del repositorio) se incrusta al compilar. Google no considera secreto el «client secret» de una app instalada; lo que protege la cuenta es PKCE + el permiso de la persona.
- **Prueba entre dispositivos:** cada dispositivo escribe solo `prueba-fase0-<dispositivoId>.json` y lee los de los demás (el mismo patrón que usará la sincronización de notas, §5).

### 8.2 Fase 1: Biblioteca y núcleo compartido (v0.2) — especificada el 2026-12-13

**Problema.** Hoy la app solo recuerda «el último libro» y lo reconoce por el nombre del archivo. Las notas necesitan saber de qué libro son, con una respuesta que sea la misma en el PC, en la tablet y en el servidor de Claude.

**Incluye**
1. **Identidad por contenido:** `libroId` = huella SHA-256 del archivo EPUB. Mismo archivo, mismo libro, se llame como se llame.
2. **Biblioteca:** cada libro con portada, título, autor y porcentaje leído; el último leído primero; tocar un libro lo abre donde se dejó. El aspecto (cuadrícula de portadas o lista) lo define el trabajo de diseño (`docs/diseno.md`).
3. **Añadir y quitar** libros en este dispositivo.
4. **Progreso por libro:** posición actual (CFI), porcentaje y fecha de la última lectura. No se guarda una «posición máxima» (§3.3).
5. **Migración sin pérdidas** del libro y la posición que ya existen en v0.1.
6. **Núcleo `core`** en `app/src/core/`: modelo de datos (Libro, Progreso), cálculo del `libroId`, `schemaVersion` y rutas de archivos en el Drive. Regla: nada de pantalla ni de Tauri dentro, para poder moverlo a un paquete propio en la Fase 5, cuando lo use el servidor MCP.
7. La comprobación de actualizaciones deja de esperar a que cargue el libro.

**No incluye:** notas (Fase 2), subir los libros al Drive y sincronizar (Fase 4), Claude (Fase 5).

**Decisiones**
- Los libros se suben a `MI lector/Libros/` en la Fase 4, junto con la sincronización. Mientras tanto, se abre el mismo archivo en cada dispositivo y la huella coincide.
- Sin estanterías ni colecciones por ahora: orden por última lectura y, si la lista crece, un buscador.
- Otra edición u otro archivo del mismo libro tiene otra huella y es «otro libro». Se acepta: cuando los libros vivan en el Drive, todos los dispositivos usarán el mismo archivo. Si alguna vez hace falta, se añadirá «unir con…».

**Diseño visual:** se trabaja en paralelo en otra sesión (dirección visual, motor de temas a partir de una paleta, `docs/diseno.md`). La Fase 1 construye las pantallas con marcado semántico y las variables del tema; el estilo final se aplica al integrar.

### 8.3 Fase 2: Notas en local (v0.3) — especificada el 2026-12-14

**Problema.** Es el corazón del producto: anotar mientras se lee sin perder nada. Todo vive en local, con el modelo ya preparado para que la Fase 4 lo sincronice y la Fase 5 se lo dé a Claude.

**Se entrega en tres partes**, cada una usable en la tablet:

**2.1 Subrayar y anotar (v0.3.0)**
1. Mantener pulsado y arrastrar para seleccionar. Aparece abajo una barra fija (no flota sobre el texto, para no chocar con el menú de Android) con los 5 colores de la paleta del libro, «+» para la paleta amplia, el estilo de marca y «Nota».
2. Estilos de marca: **fondo** (por defecto), **línea inferior** y **ondulado**. Los tres los dibuja foliate.
3. Tocar un subrayado abre su globo: ver la nota, escribirla o editarla, cambiar color o estilo, o borrar (con un segundo toque).
   - **La nota se guarda sola** (decidido el 2026-12-14, v0.3.2): no hay botón «Guardar», ni «Cancelar», ni «Editar». Se guarda 600 ms después de la última tecla y también al cerrar, al cambiar color o estilo, al pasar de página y al volver a la biblioteca. Sin texto, el globo abre el editor; con texto, tocarlo lo vuelve editable. Vaciada, queda como subrayado sin nota.
4. Nota breve o larga **sin elegir**: se escribe y ya. Si pasa de unos 280 caracteres o tiene varios párrafos, se muestra como ficha. Formato sencillo: negrita, cursiva y listas.
5. Paleta del libro: 5 colores en orden estable (no se mueven bajo el dedo). Un color nuevo de la paleta amplia entra al principio y sale el último.
6. Se guarda lo acordado en §2.5 y §2.2.1: cfi, fraccion, cita, prefijo y sufijo; creadoEn inmutable; version; borrado lógico.

**Orden decidido (camino B, 2026-12-14):**
1. **2.2a — escalas de nota:** nota al margen, nota de capítulo y cuaderno del libro. Completan el modelo de la v1.
2. **La regla del pie y la espina de pescado:** ver y recorrer los subrayados. *Desde el 2026-12-17 se entra primero por el cajón del libro (ver «2.3 Encontrar y recuperar»).*
3. **El cajón:** cuando ya haya notas de sobra para que «una nota te encuentre». Reparto: la sesión de diseño hace la experiencia y la pantalla; la de backend, la mecánica (el azar con criterio, `vistas`, filtros, búsqueda e ir a la nota en su libro), con una API probada.
4. **Etiquetas libres y enlaces entre notas: fuera por ahora**, para más adelante (posiblemente junto con Claude, que etiqueta sus notas en la Fase 5). El modelo ya tiene los campos.

**Hojear** (idea del 2026-12-14): pellizcar para alejar abre una vista de corrido (letra reducida, `flow=scrolled`, deslizar con impulso, capítulos y marcas visibles); acercar o tocar un punto vuelve a leer ahí. En el PC, Ctrl + rueda o un botón. **Hojear no cuenta como leer:** mientras se hojea no se guardan la posición ni los días de lectura; solo la posición final si se elige leer ahí (§3.3, §5). Primero un prototipo de la sesión de diseño; la parte técnica (capturar el pellizco sin el zoom del sistema) se prueba en la tablet.

**2.3 Encontrar y recuperar (especificada el 2026-12-17).** Reemplaza el antiguo «2.3 Ver tus notas». Juan la pidió así:
recuperar las notas depende de **dónde estás**: dentro de un libro no es lo mismo que en la biblioteca. Primero se entra
a un cajón simple y desde ahí se pasa a la espina de pescado. La espina es uno de los mayores aportes de la app, así
que su belleza es un requisito, no un adorno.

*A. Regla transversal: saltar no es leer.* Ir a otra parte del libro desde el cajón, la espina, la lupa o los
marcadores es un **salto**. Un salto no guarda la posición ni los días de lectura, igual que hojear (§3.3, §5): así no
hay spoilers sincronizados ni un avance falso en el otro dispositivo. Mientras tanto se ve «← Volver a donde ibas».
La posición nueva cuenta cuando se pasa página ahí, porque eso ya es leer. Volver o cerrar devuelve al punto de partida.

*B. Dentro del libro: el cajón del libro* (historial simple).
- Se abre con «Todas las notas», arriba del menú de notas de la barra, y al tocar la regla del pie.
- Lista **todo** lo marcado en el libro:
  - subrayados, con o sin nota;
  - notas al margen y notas de capítulo;
  - marcadores, con o sin nota;
  - entradas del cuaderno, que no tienen posición y van en su propio grupo.
- Orden por posición, agrupado por capítulo (por defecto), o por fecha, de la más reciente a la más antigua.
- Filtros mínimos:
  - por tipo: Subrayados · Notas · Marcadores · Cuaderno;
  - por color;
  - una caja para buscar en el texto de las notas y en las citas.
- Tocar una ficha da el salto al pasaje con su nota abierta. Una entrada del cuaderno abre el cuaderno.
- Un botón **«Ver como espina»** cambia a la espina de pescado.

*C. La espina de pescado.*
- **Siempre horizontal**, en cualquier dispositivo: usa el lado largo de la pantalla. En el teléfono vertical obliga a
  girarlo: se bloquea la orientación si Android lo permite y, si no, la espina se dibuja girada 90°.
- Anatomía:
  - el libro es la espina dorsal;
  - los capítulos son las vértebras, con un largo proporcional a su extensión;
  - cada marca es una espina que termina en una fichita.
- Los tipos se distinguen a simple vista: subrayado sin nota, subrayado con nota, al margen, de capítulo, marcador sin
  nota y marcador con nota. El cuaderno, que es del libro entero, tiene un lugar propio (por ejemplo, la cabeza del pez).
- Marca «estás aquí» con la posición actual.
- Resuelve la **densidad**: un capítulo con 40 subrayados no puede volverse una mancha. Puede agrupar, ampliar con el
  pellizco o desplegar la vértebra; la sesión de diseño propone cómo.
- Tocar una fichita da el salto, igual que en el cajón.
- Proceso:
  1. La sesión de diseño hace **prototipos** con datos densos y realistas.
  2. Juan elige uno.
  3. Codex lo implementa fielmente.
  4. Diseño pule el resultado.

*D. Fuera del libro: el cajón general.* Los **subrayados solos, sin comentario, cuentan como notas** con el mismo peso que las comentadas, tanto en la sorpresa como en el fichero. Es el de §2.2.1: *una nota te encuentra* (azar con criterio) y debajo el
fichero de todas las notas, filtrable por libro, autor, tipo y texto. Tocar una nota abre su libro y da el salto. Va
después del cajón del libro y de la espina.

*D bis. El azar en el tiempo (especificado el 2026-12-18).* Juan quiere un azar de verdad: que el pasado pese más, pero
que también pueda aparecer una nota de hace unas semanas. Así se elige la nota:

1. **Se sortea primero un momento y después una nota.** No se sortea entre notas. Así, cada **época** tiene una
   probabilidad según el tiempo que abarca, no según cuántas notas tiene: un mes en que se subrayaron 300 cosas no
   ahoga a un año tranquilo con 10. El costo es que una nota aislada en una época sin otras sale más a menudo; el
   descanso del punto 4 lo compensa.
2. **El momento** se mide como «hace cuánto», entre hoy y la primera nota (`H` = hoy − primera nota). Se sortea así:
   - con probabilidad `PROB_RECIENTE` (0,2), una edad uniforme dentro de las últimas `VENTANA_RECIENTE` (8 semanas):
     **lo reciente siempre tiene su oportunidad**, sin importar cuántos años tenga el historial;
   - si no, una edad `u · H`, con `u` de una distribución Beta(1, `SESGO_PASADO`) y `SESGO_PASADO` = 0,7. Se sortea sin
     librerías: `u = 1 − (1 − r)^(1 / SESGO_PASADO)`, con `r` uniforme entre 0 y 1. Con 1 es uniforme; cuanto más
     bajo, más pesa el pasado lejano. Con estos valores, en un historial de 3 años, cerca de la mitad de las
     sorpresas salen de la mitad más antigua, cerca de una de cada cuatro de las últimas 8 semanas, y cualquier momento es posible;
   - si el historial es más corto que la ventana reciente, la edad es uniforme sobre todo el historial.
3. **La nota** es la que tiene el `creadoEn` más cercano a ese momento. Si hay varias igual de cercanas, se elige al azar
   entre ellas.
4. **Descanso:** se salta la última nota mostrada y las mostradas en los últimos `DESCANSO` días (30), según `vistaEn`, y
   se pasa a la siguiente más cercana. Si todas descansan, gana la más cercana que no sea la última mostrada.
5. **Pesan igual** los subrayados solos y las notas comentadas (§2.2.1). Solo cuentan el tiempo y el descanso.
6. Los cuatro parámetros (`PROB_RECIENTE`, `VENTANA_RECIENTE`, `SESGO_PASADO`, `DESCANSO`) viven juntos en una constante
   documentada, para que Juan los ajuste con la experiencia.

*E. La lupa: buscar en el libro.*
- Un botón con lupa en la barra de lectura. Busca palabras, frases y nombres.
- No distingue mayúsculas ni tildes («Aureliano» encuentra «aureliano» y «AURELIANO»; «arbol» encuentra «árbol»).
  Encuentra partes de palabras. Tolerar errores de escritura queda fuera: es caro y llena la lista de ruido.
- Resultados agrupados por capítulo, con un extracto del pasaje y el total de coincidencias.
- Tocar un resultado da el salto y resalta la coincidencia. Unas flechas pasan a la anterior y a la siguiente sin volver
  a la lista.
- **Antispoiler:** los resultados más allá de donde vas leyendo (no de la página consultada tras un salto) muestran el capítulo, pero el extracto se ve tapado hasta
  tocarlo.
- La hace foliate (`view.search`, con opciones de tildes y mayúsculas). No hace falta un índice propio.

*F. La biblioteca: encontrar libros sin saturar.*
- Una sola caja de búsqueda, que busca en el título y el autor.
- Ordenar por Última lectura (por defecto), Título, Autor o Añadido.
- Cuatro filtros rápidos: Todos · Leyendo · Sin empezar · Terminados.
- Filtrar por autor: tocar el autor en la ficha del libro muestra sus libros. No hay lista desplegable de autores.

*G. La ficha del libro.* Un botón de información en cada tarjeta de la biblioteca.
- **Del EPUB:**
  - título, autores, editorial, año de publicación, idioma, sinopsis, temas, identificador (ISBN) y tamaño;
  - número de capítulos;
  - páginas: las reales si el EPUB trae lista de páginas impresas; si no, «≈ N páginas» estimadas por la cantidad
    de texto, siempre marcadas como estimación.
- **Tu experiencia con el libro:**
  - progreso, cuándo lo empezaste, el último día leído, los días leídos y el tiempo total;
  - en qué dispositivos lo leíste;
  - cuántos subrayados, notas y marcadores tiene;
  - su estado: leyendo, terminado o dejado.
- **Acciones:** abrir, ver sus notas (abre el cajón del libro), «Marcar como terminado» (la confirmación del usuario de
  §2.2.1, punto 5) y quitar del dispositivo.
- Los datos nuevos del EPUB se guardan en la ficha como **campos opcionales, sin subir `schemaVersion`**, para que un
  dispositivo con la v0.4 no deje de sincronizar. Los libros ya añadidos se completan en segundo plano, como los colores.

*H. Axioma: todo libro está en todos los dispositivos* (decidido por Juan el 2026-12-17).
- Cuando aparece un libro nuevo en la biblioteca compartida, cada dispositivo lo descarga solo, apenas pueda, sin
  tocar nada y con cualquier conexión.
- La única excepción es un libro que se quitó en ese dispositivo.
- Descarga de uno en uno. Comprueba la huella. Si falla, reintenta en el ciclo siguiente.
- Si no hay espacio, avisa.
- Tocar un libro que aún no llegó lo pone primero en la cola.

**Orden de trabajo de Codex (2026-12-17):**
1. **006** · el axioma de los libros (H).
2. **003, rehecha** · el cajón del libro, la regla del pie, los datos del mapa y saltar no es leer (A, B y la base de C).
3. **007** · la lupa (E).
4. **008** · la biblioteca y la ficha del libro (F, G).

En paralelo, la sesión de diseño hace los prototipos de la espina (C). Cuando Juan elija, va la tarea de dibujarla, y
después el cajón general (D).

*Actualización del 2026-12-18:* el orden lo reemplaza «2.4 Arquitectura de la experiencia», más abajo. El cajón general
(D) se adelanta y va antes de la espina.

**2.4 Arquitectura de la experiencia (decidida el 2026-12-18).** Juan pidió una propuesta experta que no siguiera al pie
de la letra sus palabras. Principio: **la página manda.** Mientras se lee, nada compite con el texto. Las herramientas
aparecen cuando se piden y caben en tres botones.

*1. Leyendo (todos los dispositivos):*
- La pantalla está limpia: barra y pie ocultos. Es el modo compacto actual generalizado.
- Deslizar pasa de página. **Tocar los lados no hace nada** (Juan, 2026-12-18): se pasaba de página sin querer. En el PC
  siguen el teclado y los botones del pie.
- Tocar el centro muestra u oculta las barras. Es el estándar de los lectores, así que no hay que aprender nada.
- **Marcador = doblar la esquina:** un toque en la esquina superior derecha de la página la dobla o la desdobla. La
  esquina doblada se ve en las páginas marcadas. Reemplaza «Marcar esta página» del menú.
- Se mantienen mantener pulsado y arrastrar para subrayar, y pellizcar para hojear (cuando se apruebe).
- La pestaña «MI» del modo compacto deja de hacer falta: la reemplaza el toque en el centro.

*2. Las barras, cuando se piden:*
- Arriba: volver · título · **lupa** · **notas** · **Aa**. No hay más botones.
- Abajo: la **regla del pie**, con el avance, las marcas y el capítulo. Tocarla abre el cajón del libro.
- **El botón de notas abre el cajón del libro directamente.** Desaparece el menú de cuatro opciones:
  - los marcadores son un filtro del cajón;
  - «Nota de este capítulo» y «Nueva entrada de cuaderno» son acciones dentro del cajón.
- **Las hojas** (cajón, lupa, Aa, notas):
  - con la pantalla horizontal y al menos 900 px de ancho, salen como **panel lateral derecho**, con el libro visible;
  - en vertical o en pantallas estrechas, salen **desde abajo**.
- **Del cajón a la espina:** un interruptor «Lista | Espina» arriba del cajón. La espina ocupa toda la pantalla, en
  horizontal.
- **«← Volver a donde ibas»** (salto, punto A) flota sobre la regla, aunque las barras estén ocultas.

*3. Fuera del libro: un fichero con tres pestañas.* Son **LIBROS · NOTAS · REGISTRO**, pestañas de cartón como las de un
fichero de biblioteca. No lleva barra de iconos abajo: es lo que hace genérica una app.
- **LIBROS:**
  - la búsqueda, el orden y los filtros (punto F);
  - las fichas con su botón de información (punto G);
  - **una vez al día**, una fichita discreta arriba con «Una nota te encontró», que se puede descartar. Si saliera
    siempre, dejaría de ser sorpresa.
- **NOTAS:** el cajón general (punto D). Abre con «una nota te encontró» y debajo está el fichero de todas las notas.
- **REGISTRO:** la historia por años, más adelante. Hasta entonces, la pestaña no aparece.
- **Drive deja de ser un botón** y pasa a ser un sello pequeño de estado: «al día», «sincronizando», «sin conexión» o
  «revisar». Al tocarlo se abre el panel de Drive. «Añadir libro» queda como un «+».

*4. En el PC:* flechas o AvPág para pasar página; Ctrl+F para la lupa; N para las notas; Esc para cerrar la hoja abierta.

*Descartado, con su motivo:*
- Deslizar para cambiar de pantalla: choca con pasar página. Cambiar de vista siempre es con algo visible.
- Una barra flotante con muchas opciones: tapa el texto y obliga a recordar iconos.
- Gestos secretos: nadie los descubre.

*Principio sobre medir (Juan, 2026-12-18):* la app no debe sentirse como un tablero de indicadores. **Registrar no es
mostrar.** Se siguen guardando los días de lectura y los demás datos, porque lo que no se guarda no se recupera. Las
pantallas deciden caso a caso qué se muestra, y Juan decidirá más adelante qué mediciones quitar o suavizar. Se
prefiere el relato («lo empezaste en febrero, en la tablet») a los contadores, las rachas y los totales.

**Orden de trabajo de Codex (actualizado el 2026-12-18):**
1. **006** · los libros en todos los dispositivos (H).
2. **009** · la navegación: lectura limpia, toques, esquina, barras, hojas, pestañas, el sello de Drive y los atajos
   (2.4).
3. **003** · el cajón del libro, la regla y saltar no es leer (A, B), ya sobre la navegación nueva.
4. **011** · la espina de pescado, *el pez* (C).
5. **007** · la lupa (E).
6. **008** · la biblioteca y la ficha del libro (F, G).
7. **010** · el cajón general y «una nota te encuentra» (D).

**La espina elegida (2026-12-18): A, *el pez*.** El aspecto y el método de acomodo están en `docs/diseno.md` §7 ter, y el prototipo de referencia es `diseno/prototipos/espina/a-pez.html`. Del capítulo abierto, que es lo más importante: es un lienzo libre en los dos ejes; cada subrayado se ve como un tramo de su inicio a su fin; las fichas muestran el comienzo y el final del pasaje y se acomodan por perfil; tocar una ficha la despliega en su sitio, con «Ir al pasaje»; y un interruptor «Espina | Leer» pasa al relato del capítulo. Para dibujar el tramo, el ancla gana `fraccionFin`, opcional.

**Decisiones**
- Sin botón «Consultar a Claude» hasta la Fase 5. El tipo `consulta` del modelo queda listo.
- Búsqueda en notas: dentro del cajón (2.3).
- Historial de versiones de cada nota: descartado por ahora (la sincronización solo usa `version`).
- Exportar: más adelante.
- Primero lo incierto: la selección con el dedo en Android se prueba en la tablet con la v0.3.0 antes de construir 2.2 y 2.3.

**Diseño:** la sesión de diseño hace las pantallas de 2.1 (barra de selección, globo, editor y selector de color) sobre el marcado funcional que deja esta fase.

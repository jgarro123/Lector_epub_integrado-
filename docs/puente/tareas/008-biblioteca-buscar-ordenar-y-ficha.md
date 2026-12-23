# 008 · Biblioteca: buscar, ordenar y ficha del libro

Estado: en curso (Claude, sesión «Biblioteca», por encargo de Juan del 2026-12-23): código y pruebas entregados; falta que la coordinadora ejecute `verificar`
Rama: la de esa sesión. Las pruebas se escriben, pero las ejecuta la sesión coordinadora (CLAUDE.md)
Integrar: sí
Publicar: no
Orden: 006 → 009 → 003 → 011 → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Encontrar libros sin saturar la pantalla. Cada libro tiene además su **ficha**, con los datos del EPUB y la historia
de Juan con ese libro.

## Contexto
- La especificación §8.3, «2.3 Encontrar y recuperar», puntos F y G. También §2.2.1, puntos 4 y 5 (días de lectura;
  inicio y terminado).
- Ya existe:
  - en `metadatos.ts`: título, autor, idioma, portada y color, con foliate;
  - foliate también expone `metadata.publisher`, `published`, `description`, `subject` e `identifier`, además de
    `book.pageList` y las secciones con su tamaño;
  - los días de lectura están en la tabla `lecturas`, el progreso en `progreso` y las notas en `notas`;
  - el nombre de cada equipo está en los archivos `dispositivos` que trae la sincronización.
- **Compatibilidad de la sincronización:** los campos nuevos de la ficha son **opcionales y sin subir
  `schemaVersion`**. Comprueba que `registroValido` los acepte y que un dispositivo con la v0.4 no deje de
  sincronizar. Esto necesita una prueba.

## Qué hacer

### 1. Biblioteca
- `input#buscar-libros[type=search]`: filtra mientras se escribe, por título y autor, sin distinguir tildes ni
  mayúsculas.
- `#orden-libros`: Última lectura (por defecto, según el `leidoEn` más reciente), Título, Autor y Añadido. La elección
  se recuerda en el dispositivo.
- `#filtros-libros`: Todos · Leyendo · Sin empezar · Terminados, con `button[data-filtro][aria-pressed]`.
  - Leyendo: tiene avance y no está terminado.
  - Sin empezar: no tiene días de lectura.
  - Terminados: los confirmados por el usuario.
  - «Dejado» no es un filtro; solo aparece en la ficha.
- Un filtro por autor, que se activa desde la ficha: `#filtro-autor`, con el nombre y una × para quitarlo.
- `#biblioteca-sin-resultados` cuando no queda nada.
- Todas las funciones de filtrar y ordenar son **puras** y viven en `core/biblioteca.ts`.

### 2. Ficha del libro
- Un `button.btn-info-libro` en cada tarjeta, con un icono de información. Abre `section#hoja-libro.hoja`.
- **Datos del EPUB:**
  - título, autores, editorial, año (de `published`), idioma, sinopsis (`description` sin HTML, plegable si es
    larga), temas, identificador o ISBN, tamaño y número de capítulos;
  - **páginas:**
    - las reales si hay `pageList`;
    - si no, «≈ N páginas», estimadas a partir de los caracteres del texto. Elige una constante razonable y
      documéntala.

    Siempre indica cuál de las dos es.
  - Se calculan al añadir el libro. Los libros que ya existen se completan **en segundo plano** al arrancar, como
    `completarColores`, sin bloquear la biblioteca.
- **Tu experiencia con el libro:**
  - el progreso;
  - empezado el (primer día de `lecturas`) y último día leído;
  - los días leídos y el tiempo total;
  - leído en (los nombres de los equipos);
  - el número de subrayados, notas y marcadores;
  - el estado: leyendo, terminado o dejado (sin leer en más de 3 meses).
- **Acciones:**
  - Abrir.
  - «Ver sus notas»: abre el libro y su cajón (de la 003).
  - **«Marcar como terminado»** y «Quitar la marca de terminado». Es un campo de la ficha (`terminadoEn`, opcional) y
    se sincroniza.
  - Quitar del dispositivo. Mueve aquí el «Quitar» de la tarjeta, para despejarla.
  - Tocar el autor aplica el filtro por autor.

### 3. Ajustes del 2026-12-18 (§8.3, 2.4)
- La biblioteca vive en la pestaña **LIBROS** del fichero (de la 009). La búsqueda, el orden y los filtros van dentro
  de esa pestaña.
- **Registrar no es mostrar.** Juan no quiere que la app se sienta como un tablero de indicadores.
  - Calcula todos los datos de «Tu experiencia» en una función pura y pruébala.
  - En la pantalla, cada dato va en su propio elemento (`[data-dato="dias|tiempo|notas|…"]`), para poder ocultarlo
    o convertirlo en relato sin tocar la lógica.
  - Juan y diseño decidirán después qué se muestra y cómo. No añadas rachas, metas ni comparaciones.

### 4. Estilo
Funcional y mínimo, en el bloque PROVISIONAL. La sesión de diseño viste la ficha y los controles.

## Criterios de aceptación
- [ ] Buscar «garcia» encuentra a «García Márquez». Ordenar y filtrar se combinan con la búsqueda.
- [ ] La ficha muestra los datos del EPUB de prueba y las páginas indicando si son reales o estimadas.
- [ ] «Tu experiencia» cuadra con los datos guardados de días, notas y progreso.
- [ ] Marcar como terminado cambia el filtro y llega al otro dispositivo.
- [ ] Un archivo de biblioteca con los campos nuevos lo acepta el motor de sincronización sin subir `schemaVersion`.
- [ ] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias:
  - en `core/biblioteca.test.ts`: buscar, ordenar, filtrar y estado (leyendo, terminado, dejado);
  - la estimación de páginas;
  - el resumen de la experiencia a partir de lecturas y notas simuladas;
  - en `archivos-sync.test.ts`: la compatibilidad de los campos opcionales.
- E2E (`biblioteca.spec.ts`):
  1. Añadir dos EPUB y buscar uno.
  2. Ordenar por título.
  3. Abrir la ficha y ver la editorial o el año del fixture (amplía `prueba.epub` o crea un fixture con esos
     metadatos).
  4. Marcar como terminado y comprobar el filtro Terminados.
  5. Tocar el autor y ver el filtro.

## Fuera de alcance
- El registro por años.
- La miniatura «Tu año».
- Las estanterías y colecciones.
- Editar los metadatos a mano.

## Cómo quedó (2026-12-23)

La tarea se escribió para la 0.4. Esto es lo que se adaptó y lo que se decidió por Juan:

- **Los controles no estorban.** Con un libro no hay ninguno; con menos de seis, solo una lupa; con seis o más, la caja
  de búsqueda está a la vista. Los filtros y el orden van dentro de «Filtrar», como en el cajón.
- **Los filtros reparten todos los libros.** «Leyendo» es tener avance **o** días de lectura; «Sin empezar», ni una cosa
  ni la otra. Con la definición original, un libro quitado y vuelto a añadir no salía en ninguno.
- **La búsqueda va por palabras sueltas** en el título y el autor: «soledad garcia» también encuentra.
- **La historia se cuenta con frases.** Los días leídos, el tiempo, el porcentaje y los totales se calculan en
  `resumirExperiencia` (`core/biblioteca.ts`) y están probados, pero no se pintan. Cada frase lleva su `data-dato`:
  `lugar`, `inicio`, `ultima`, `estado`, `equipos` y `marcas`.
- **Qué día se terminó:** el último en que se llegó al final (97 % o más); si no consta, el último día leído. No es el día
  en que se tocó el botón (§2.2.1, punto 5).
- **Páginas:** 1800 caracteres con espacios por página estimada (`CARACTERES_POR_PAGINA`), redondeadas a decenas. Las
  reales son la última página numerada de la lista del EPUB, y dicen «en papel».
- **«Ver sus notas»** solo aparece si hay alguna, y abre el libro de consulta: no mueve el avance.
- **Quitar un libro** no toca sus notas ni sus días. Además recuerda si estaba terminado y deja salir esa marca hacia los
  demás dispositivos.
- **Los libros antiguos se completan con la biblioteca a la vista**, no al arrancar: recorrer los EPUB daría tirones a la
  página que se esté leyendo. Tras tres intentos fallidos se deja de insistir, salvo que se abra su ficha.

**Campos nuevos en la ficha compartida**, opcionales y sin subir `schemaVersion`: `datos`, `terminadoEn` (día, o `null` si
se quitó la marca), `marcaEn` y `actualizadoEn`. `core/archivos-sync.ts` no cambió: son las mismas reglas de la 0.9.2. Al
combinar (`core/sincronizacion.ts`), los datos y la marca se recuperan de cualquier copia, aunque gane otra ficha.

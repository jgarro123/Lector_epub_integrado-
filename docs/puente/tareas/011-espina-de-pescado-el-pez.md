# 011 · La espina de pescado: el pez

Estado: revisada (Claude, 2026-12-21: informe y código leídos y recorrida en Edge; falta la revisión de fidelidad de diseño)
Rama: codex/011-espina (desde la rama de la 003)
Integrar: sí
Publicar: no
Orden: 006 → 009 → 003 → **011** → 007 → 008 → 010 (actualizado el 2026-12-18)

## Objetivo
Construir **fielmente** la espina de pescado que Juan eligió: *el pez*. Juan la considera uno de los mayores aportes
de la app. Aquí la fidelidad al prototipo importa más que en cualquier otra tarea: no la simplifiques ni la
reinterpretes. Si algo no se puede, pregunta en el informe.

## Contexto
- **La especificación visual y el método:** `docs/diseno.md` §7 ter, y el **prototipo de referencia**
  `diseno/prototipos/espina/a-pez.html` (con `comun.js` y `comun.css`). Están en la rama `claude/diseno-visual-f41873`
  (commits `bf43bd2`, `139292c` y `39d9042`, rebasada sobre `main` 7aa9c3d: se integra en avance rápido). Si esa rama aún no está integrada en tu base, léelos con
  `git show claude/diseno-visual-f41873:docs/diseno.md` y abre el prototipo desde
  `.claude/worktrees/diseno-visual-f41873/diseno/prototipos/espina/`. **No edites esa carpeta.** Si Juan autoriza
  integrar la rama de diseño, hazlo primero y anótalo en el informe.
- **La especificación funcional:** `docs/especificacion.md` §8.3, puntos 2.3 A, B y C, y 2.4.
- **De la 003 reutilizas** `construirMapa`, `capitulos()`, `saltarA()` con «saltar no es leer», el cajón del libro
  con su interruptor «Lista | Espina» (que esta tarea activa) y el mecanismo de hojas de la 009.
- **Principios de Juan que no se negocian:**
  - **un subrayado solo, sin comentario, es una nota completa**, con su propia espina y su ficha con la cita;
  - **registrar no es mostrar**: no hay contadores, totales ni porcentajes. «Más notas» no dice cuántas. Las únicas
    cifras son de lugar: el número del capítulo y la página dentro del capítulo en «Leer».

## Qué hacer

### 1. Datos: el final de cada subrayado
- Añade `ancla.fraccionFin?` (opcional) a las notas nuevas con rango: la fracción al terminar la selección. Si la
  selección cruza páginas o capítulos, es la de la última parte.
- **Compatibilidad:** es un campo opcional y **no sube `schemaVersion`**. Comprueba con una prueba que
  `archivos-sync` lo acepta y lo conserva al editar desde un dispositivo que no lo conoce (`completar`).
- Para dibujar, el final del tramo es `max(fraccionFin ?? fraccion, fraccion + largoCita / caracteresDelLibro)`.
  `caracteresDelLibro` se calcula con el libro abierto, a partir del texto de sus secciones, y se guarda en memoria
  mientras el libro está abierto. Va en una función pura, `finDeTramo(...)`, en `core/mapa.ts`, con sus pruebas.

### 2. La vista del libro entero
Sigue §7 ter, «Vista del libro entero», punto por punto:
- siempre horizontal; en el teléfono vertical, la espina se dibuja girada 90° con el sello «Gira el teléfono»;
- la barra: «‹ Cajón», el título en cursiva y «Lista | Espina»;
- la cabeza con el cuaderno, el opérculo, la espina firme hasta «estás aquí» y punteada después, y la cola;
- las vértebras proporcionales a la extensión del capítulo, cada una tocable;
- los subrayados como espinas inclinadas en ranuras, con la **aleta** (sus medidas por dispositivo) y el estilo en
  el trazo;
- las fichitas en carriles con su hilo;
- «más notas» sin número;
- los marcadores como cintas, la nota de capítulo como pestaña, «estás aquí» y el estado sin marcas.

Para el dibujo, SVG.

### 3. El capítulo abierto (lo más importante)
Sigue §7 ter, «El capítulo abierto», al pie de la letra:
1. **Tramos** en pistas paralelas.
2. **Fichas** de ancho fijo, con comienzo … final cortado en palabras completas, la cita con su color y estilo y la
   nota debajo.
3. **El acomodo por perfil (skyline):** la medición real en el DOM, la escala horizontal, el perfil por celdas de
   6 px, el orden del libro, los desplazamientos probados, el coste `y + 0,45·|x − ideal|` y el tamaño del lienzo.
   **Va en una función pura en `core/`**, que recibe las medidas y devuelve las posiciones, para poder probarla sin
   pantalla. Los parámetros van en una constante exportada y documentada.
4. **Hilos** en Bézier vertical.
5. **Navegación libre** en los dos ejes: arrastre con el dedo, y en el PC arrastre o rueda. Al abrir, la vista se
   centra. Arriba quedan fijos la miniatura «Todo el libro» y el interruptor «Espina | Leer». El pellizco, solo si
   sale sin pelear con el sistema; si no, anótalo en el informe.
- **Tocar una ficha la despliega en su sitio:**
  - se agranda hasta 460 px, con borde y sombra dura, y el resto se atenúa;
  - el lienzo se corre si la ficha se sale de la vista;
  - abajo tiene «Cerrar» e **«Ir al pasaje»**, que llama a `saltarA` con «← Volver a donde ibas»;
  - tocar fuera la cierra.
- **«Leer»:** el capítulo como relato en una columna (máximo 640 px). Lleva el título, la nota del capítulo y cada
  marca completa en orden, con su página dentro del capítulo. Tocar una entrada da el salto.

### 4. Estilo
**Aquí sí implementas el aspecto**, porque es parte de la especificación: copia del prototipo las medidas, trazos y
colores, usando las variables del tema. Pon el CSS en un bloque propio y marcado de `styles.css`
(`/* ESPINA (tarea 011) */`), para que la sesión de diseño lo pula después sin buscarlo.

## Criterios de aceptación
- [x] El libro entero y el capítulo abierto se ven como el prototipo en teléfono horizontal, tablet y PC, con un libro
      denso (puedes reutilizar los datos de prueba del prototipo).
- [x] Los subrayados solos tienen su espina y su ficha con la cita, al mismo nivel que los comentados.
- [x] En un capítulo con 40 marcas largas, ninguna ficha se monta sobre otra y cada una queda cerca de su pasaje.
- [x] El lienzo se recorre en los dos ejes. Desplegar una ficha y pulsar «Ir al pasaje» salta sin guardar la
      posición, y «Volver a donde ibas» regresa.
- [x] «Leer» muestra el capítulo como relato.
- [x] No hay ninguna cifra salvo el número de capítulo y la página en «Leer».
- [x] En el teléfono vertical se ve girada, con «Gira el teléfono».
- [x] `fraccionFin` viaja y se conserva en la sincronización sin subir `schemaVersion`.
- [x] `npm run verificar` en verde.

## Pruebas obligatorias
- Unitarias:
  - `finDeTramo`: con `fraccionFin`, sin ella, y una cita larga sin ella;
  - las pistas de tramos que se pisan;
  - **el acomodo por perfil**, con medidas simuladas: ninguna ficha se superpone, todas respetan el orden y la
    cercanía, y la ficha cae en el lado de menor coste;
  - el corte de comienzo … final en palabras completas;
  - la compatibilidad de `fraccionFin` en `archivos-sync`.
- E2E (`e2e/espina.spec.ts`):
  1. Un libro con subrayados en dos capítulos (uno sin comentario y otro con nota), un marcador y una entrada de
     cuaderno.
  2. Abrir el cajón y pasar a «Espina»: se ven la cabeza con el cuaderno, las espinas y «estás aquí».
  3. Abrir el capítulo 2: tramos y fichas sin superposición. Comprueba los rectángulos en el DOM.
  4. Desplegar la ficha e «Ir al pasaje»: el libro va allí con la posición guardada intacta. Volver.
  5. Cambiar a «Leer» y ver el relato.
  6. Con 390 × 844: la espina se ve girada y aparece «Gira el teléfono».

## Fuera de alcance
- Las notas de Claude (fase 5; ya tienen su trazo punteado previsto).
- Las etiquetas y los enlaces.
- Hojear.

## Notas
- **Cuando termines, la sesión de diseño revisará la fidelidad con el prototipo.** En el informe incluye capturas o la
  lista de diferencias que conozcas.
- Si el rendimiento sufre con unas 300 marcas (en la medición y el acomodo), mide y cuéntalo en el informe antes de
  simplificar.

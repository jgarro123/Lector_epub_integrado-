# La historia lectora: todos los libros en una sola espina

**Aprobada por Juan el 2026-12-24.** Sustituye a «El registro» por años (`e-historia.html`), que no le gustó. La etapa 1 está escrita (§7 bis); las demás, no.

**Prototipo,** con todas las etapas: `diseno/prototipos/i-historia-espina.html`. Es un solo archivo: se abre sin servidor y sin internet, en el PC, la tablet o el teléfono. Libros, portadas, notas y letra son inventados. Las fuentes están en `diseno/prototipos/historia/` y se rehace con `node diseno/prototipos/historia/construir.mjs`.

## 1. La idea

Es la espina de siempre con el tiempo en lugar de las páginas. **Un libro es a la historia lo que un subrayado es al capítulo:** un tramo pegado a la espina, del día en que se empezó al último en que se leyó, con su ficha unida por un hilo. Aquí la ficha es la portada.

- **Arriba, los libros. Abajo, lo que escribiste.** Cada barra nace en el tramo de su libro, así se sabe de cuál es aunque hubiera tres a la vez.
- **Firme hasta «Hoy»**, punteada después.
- **La cabeza** dice dónde empieza la historia.

| De lejos a cerca | Vértebras | Se ve |
|---|---|---|
| Toda la historia | años | portadas pequeñas, tramos, barras y algunas notas de unas palabras |
| Un año | meses | los símbolos del lápiz y más notas |
| Un mes o un día | días | los días leídos y el título de cada libro; fichas con la cita, la nota y la letra a mano |
| Un libro | capítulos | **su espina de siempre**, sin inventar otra |

Es un solo lienzo que se acerca, no pantallas distintas. Con poca historia ya se abre de cerca: con dos semanas se ven días y fichas; con cinco años, los libros y las barras.

### Lo que decidí, y por qué
- **El tiempo sin libros se pliega.** Los huecos largos se doblan y se marcan con `//`. No se esconden ni se comentan: así un hueco no parece un reproche ni encoge lo que sí se leyó.
- **La portada te acompaña.** Mientras una lectura pase por la pantalla, su portada se queda a la vista, aunque el libro durara cinco meses.
- **Las portadas acompañan; mandan la espina y las notas** (Juan, 2026-12-24: «las imágenes más pequeñas»). Tienen un tamaño máximo y no crecen aunque haya sitio:

  | | De lejos | De cerca |
  |---|---|---|
  | Tablet y PC | 48 × 72 | 90 × 135 |
  | Teléfono | 34 × 51 | 48 × 72 |

  Como mucho van en cuatro filas, dos en el teléfono. Las que no caben se apilan en un mazo sin número; tocarlo acerca hasta que se abre. Se tocan siempre en 48 px o más. Al acercar, la espina sube y las notas ocupan más de media pantalla.
- **Qué libro es, aunque la portada sea pequeña.** De cerca, el título va escrito al lado. De lejos lo dice un rótulo al pasar el ratón, al llegar con Tab o al mantener la portada tocada, que además no la abre. En «Leer» están todos por su nombre.
- **‹ y › saltan al siguiente mes con lecturas.** Los vacíos solo se ven al arrastrar.
- **Ninguna cifra.** Un día de muchas notas no sube más que otro: no es una gráfica.

## 2. Cómo se recorre

- **Entrar:** la pestaña **Historia**, junto a Libros y Notas. También desde la espina de un libro, con «Toda la historia», en el mismo sitio donde un capítulo dice «Todo el libro». Subir un nivel está siempre ahí.
- **Desde un libro** se abre en él: sus temporadas se ven enteras y cosidas por arcos; los demás quedan suaves. «Toda la historia» los devuelve.
- **Tocar:** una portada abre su espina; una nota se despliega allí mismo; un año, mes o día se acerca. Lo vacío no se toca.
- **Atrás** (Esc, o el de Android) deshace el último paso y vuelve al mismo punto y acercamiento. Al volver de un libro, igual.
- **Leer** cuenta el mismo rato como relato: «Empezaste…», las notas, «Terminaste…».
- **Teclado:** flechas, Inicio y Fin, + − 0, Ctrl + ← / →, Tab e Intro. **Ratón:** pasar por una portada destaca lo suyo; en la pantalla táctil, mantenerla tocada.
- **El destacado se suelta** al mover, al acercar y al salir. El del libro por el que se entró dura mientras alguna de sus temporadas esté a la vista: nunca queda toda la pantalla desvaída.

## 3. Los casos

| Caso | Cómo se ve | Dónde mirarlo |
|---|---|---|
| Varios a la vez | Tramos en paralelo | Cinco años → 2025 → noviembre |
| Dejado y retomado | Un tramo y una portada por temporada; «Retomado» | «Cartas a un relojero», desde su espina |
| Releído | Igual, con «Releído» | «Los inviernos de Aurelia» |
| Terminado | El tramo se cierra con un tope. Uno abierto sigue en puntos hasta hoy; uno dejado solo se acaba | cualquiera |
| Muchas notas en un día | Se acerca al rato en que se escribió; lo que no cabe, «más notas», y de ahí a «Leer» | 15 de noviembre de 2025 |
| Sin notas | Portada y tramo, sin barras | «Las horas del norte» |
| Sin portada | Ficha con el título, como en la biblioteca | ídem |
| Quitado de la biblioteca | Portada en papel de calco con la esquina doblada. Su espina se abre sin capítulos ni «Estás aquí», que se borra al quitarlo | «Un mapa de la niebla» |
| Las pocas semanas de hoy | Días, portadas con su título y fichas desde el principio | Dos semanas |
| Meses vacíos | Plegados | Cinco años → 2023 |
| Sin historia todavía | Una frase que lo cuenta | Recién instalada |

En una nota, el símbolo dice la forma (lápiz, ficha, libro); en un tramo, el final. El color del libro acompaña, no es lo único que distingue.

## 4. Qué se recicla y qué es nuevo

**Se recicla tal cual:** `lienzoLibre` (arrastre, inercia, pellizco, rueda), `Hilera`, los símbolos, `LetraAMano`, la barra, el giro del teléfono, `‹ ›`, «Espina | Leer», la ficha desplegada y casi todos los estilos.

**Es nuevo:** la lógica del tiempo (`tiempo.ts`: temporadas y pliegues), el acomodo de portadas y notas (`dibujo.ts`) y la pantalla (`historia.ts`). Son código de prototipo, sin pruebas: una guía, no algo para copiar sin leer.

**Cambios en lo que ya existe,** listados en `construir.mjs`:
- `espina.ts`: el botón «Toda la historia» y avisar al cerrarse.
- `pez.ts`: las fichas no crecen hasta meterse debajo de ese botón.
- `styles.css`: los estilos de `#espina` tienen que servir también para `#historia` (mejor una clase común). *Hecho en la etapa 1: `.vista-espina`.*

## 5. Los datos

La historia sale solo de lo que MI lector ya guarda. **Alcanza con lo que hay:** `lecturas` (días por libro y dispositivo, desde la v0.2.1), `creadoEn` de cada nota, portada y `terminadoEn`. Un día cuenta si se leyó o si se escribió. Dos equipos el mismo día son un solo día. Una temporada nueva empieza tras 45 días sin abrir el libro, o al volver a su comienzo después de terminarlo. Abrir uno terminado por el final, para consultar algo, no es releerlo.

**Falta guardar,** por orden de urgencia:

1. **Quién era un libro quitado.** Hoy `borrarLibro` conserva sus días y sus notas, pero borraba la ficha: se perdían el título, el autor, el color y la portada en ese dispositivo. **Resuelto el 2026-12-24:** queda un recuerdo local con esos cuatro datos, y de los quitados antes se recupera lo que llegó a Drive. De un libro del que no conste nada sale una ficha en blanco, sin inventarle un nombre.
2. **Más de una fecha de terminado.** `terminadoEn` guarda solo una. Al releer y volver a marcarlo, se pierde la primera. La relectura se sigue viendo por los días, pero no cuándo se terminó cada vez.

**Límites:** las portadas no viajan por Drive (salen del EPUB al descargarlo). En un equipo nuevo se verían como fichas con título hasta entonces. El mismo libro en dos EPUB distintos sale como dos.

## 6. Rendimiento

- Las **cuentas** se hacen para toda la historia, solo al cambiar el acercamiento. El **dibujo** es solo lo visible: en pleno pellizco, la pantalla justa; quieto, algo más de media pantalla a cada lado.
- Las portadas no se rehacen, se mueven. Las barras de un mismo color van en un solo trazo. La letra a mano entra cuando el dibujo se queda quieto.

Medido en el PC (Chromium, 1280 × 800, 67 libros y 817 notas), a lo largo de un pellizco completo, en varias medidas:

| | Habitual | Peor 5 % |
|---|---|---|
| Un paso, con la disposición del navegador | 8–14 ms | 17–34 ms |

Lo más que hubo a la vez en pantalla fueron 65 portadas, 29 fichas y 843 elementos. Con 4902 notas, medido antes de achicar las portadas, las cuentas tomaron como mucho 4,3 ms (mediana). **En la tablet no está medido.** Si el PC fuera tres veces más rápido, un pellizco iría allí a entre 25 y 40 dibujos por segundo.

Para la app: leer del dispositivo solo las portadas que se ven, y guardar además una miniatura de unos 120 px para la vista de lejos.

## 7. Etapas

1. **La que ya sirve.** Primero, el recuerdo del libro quitado (§5.1). Después, la pestaña Historia con portadas, tramos, barras, pliegues, acercar y arrastrar, ‹ ›, atrás y abrir la espina de un libro.
   - Hoy esa espina solo existe con el libro abierto. Al principio se abre el libro por debajo, **sin que cuente como lectura ni mueva la posición**. Eso necesita su prueba.
2. **Las notas de cerca:** símbolos, fichas, letra a mano, ficha desplegada y «más notas».
3. **El camino de vuelta:** «Toda la historia» en la espina, los arcos y «Leer».
4. **Espina sin abrir el libro.** Guardar la lista de capítulos de cada libro la primera vez que se abre: su espina saldría al instante y el EPUB solo haría falta al entrar a un capítulo.
5. **Las varias fechas de terminado** (§5.2).

## 7 bis. La etapa 1 en la app

| Archivo | Qué hace |
|---|---|
| `core/historia.ts` | Temporadas, pliegues del tiempo, periodos y sus nombres. Sin pantalla |
| `core/acomodo-historia.ts` | Dónde van portadas, tramos y barras. Sin pantalla |
| `historia-svg.ts` | El marcado de lo que cae en la ventana visible |
| `pantalla-historia.ts` | El diálogo: gestos, teclas, atrás, portadas |
| `medida-historia.ts` | La medida de fluidez |

- **Abrir la espina de un libro no es leer.** El libro se abre debajo con el modo de consulta que ya usaba «Ver las notas». No suma un día, no mueve la posición, no cambia el libro que se reabre al arrancar y no deja nada pendiente para Drive. Si no estaba en el dispositivo, se descarga.
- **Volver.** De la espina, a la historia tal como estaba. Si se fue a la página de un capítulo o de una nota, Atrás de Android vuelve también a la historia; el botón «Biblioteca», a la biblioteca. En cuanto se pasa una página ya se está leyendo, y Atrás hace lo de siempre.
- **Un libro quitado** dice que ya no está en el dispositivo. Su espina sin capítulos queda para la etapa 4.
- **Diferencias con el prototipo:** la espina queda más centrada, porque aún no hay fichas debajo; se acerca hasta ver cerca de una semana; y con poca historia los pliegues son más pequeños.
- **La medida:** cinco toques seguidos en el título «Tu historia lectora» la enseñan doce segundos: lo que tardó en entrar, lo que tarda cada dibujo y lo que pasa entre dos dibujos de un gesto (lo habitual y el peor 5 %). Queda en `localStorage`, `mi-lector.medida-historia`, solo en ese dispositivo.

## 8. Lo que decidió Juan

Plegar los meses sin libros y llamar «Historia» a la pestaña, tal como se propuso, al aprobar el diseño.

## 9. Qué se comprobó en el prototipo

En el prototipo, con Chromium, no en la app:
- 400 vistas, cada una de diez acercamientos y ocho lugares: «Dos semanas» y «Cinco años» en 1280 × 800 y en teléfono de pie (390 × 780), y «Cinco años» en teléfono tumbado (844 × 390). Ni portadas, ni títulos, ni fichas, ni símbolos, ni rótulos, ni botones se pisan. Lo que está entero en pantalla recibe el toque en su centro.
- Los recorridos, en las cuatro primeras combinaciones: señalar, mantener tocada, abrir y volver, flechas, teclado, «Leer», entrar desde un libro. Al volver, el punto y el acercamiento son los mismos.
- Que el destacado se suelte: abrir «Las horas que no vuelve», volver con Esc y acercar seis veces, con el ratón y el teclado del navegador.
- El pellizco simulado y la espina de un libro quitado, en una versión anterior.
- La noche, a la vista, antes de achicar las portadas.

**Sin comprobar:**
- la tablet y el teléfono reales, y dedos de verdad (el pellizco y mantener tocada se simularon);
- la fluidez en Android;
- portadas reales, con formatos y colores distintos;
- un lector de pantalla.

Las pruebas del proyecto no se ejecutaron.

**Áreas de toque:** las portadas, 48 px o más. Los símbolos miden 32 × 58 px en la tablet y 26 × 48 en el teléfono: el ancho no llega a 48.

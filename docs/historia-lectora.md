# La historia lectora: todos los libros en una sola espina

Propuesta de diseño del 2026-12-24. **Pendiente de que Juan la apruebe: no se construye antes.** Sustituiría a «El registro» por años (`e-historia.html`), que no le gustó.

**Prototipo:** `diseno/prototipos/i-historia-espina.html`. Es un solo archivo: se abre sin servidor y sin internet, en el PC, la tablet o el teléfono. Libros, portadas, notas y letra son inventados. Las fuentes están en `diseno/prototipos/historia/` y se rehace con `node diseno/prototipos/historia/construir.mjs`.

## 1. La idea

Es la espina de siempre con el tiempo en lugar de las páginas. **Un libro es a la historia lo que un subrayado es al capítulo:** un tramo pegado a la espina, del día en que se empezó al último en que se leyó, con su ficha unida por un hilo. Aquí la ficha es la portada.

- **Arriba, los libros. Abajo, lo que escribiste.** Cada barra nace en el tramo de su libro, así se sabe de cuál es aunque hubiera tres a la vez.
- **Firme hasta «Hoy»**, punteada después.
- **La cabeza** dice dónde empieza la historia o guarda lo leído antes sin fecha.

| De cerca a lejos | Vértebras | Se ve |
|---|---|---|
| Toda la historia | años | portadas, tramos y barras |
| Un año | meses | portadas más grandes, símbolos del lápiz y notas de unas palabras |
| Un mes o un día | días | días leídos de cada libro, fichas con la cita, la nota y la letra a mano |
| Un libro | capítulos | **su espina de siempre**, sin inventar otra |

Es un solo lienzo que se acerca, no pantallas distintas. Con poca historia ya se abre de cerca: con dos semanas se ven días y fichas; con cinco años, portadas.

### Lo que decidí, y por qué
- **El tiempo sin libros se pliega.** Los huecos largos se doblan y se marcan con `//`. No se esconden ni se comentan: así un año sin leer no parece un reproche, y diez años en blanco no aplastan dos semanas de lectura.
- **La portada te acompaña.** Mientras una lectura pase por la pantalla, su portada se queda a la vista, aunque el libro durara cinco meses.
- **Las portadas son lo más grandes que quepan.** Cuando no caben ni pequeñas, se apilan en un mazo sin número; tocarlo acerca hasta que se abre.
- **‹ y › saltan al siguiente mes con lecturas.** Los vacíos solo se ven al arrastrar.
- **Ninguna cifra.** Un día de muchas notas no sube más que otro: no es una gráfica.

## 2. Cómo se recorre

- **Entrar:** la pestaña **Historia**, junto a Libros y Notas. También desde la espina de un libro, con «Toda la historia», en el mismo sitio donde un capítulo dice «Todo el libro». Subir un nivel está siempre ahí.
- **Desde un libro** se abre en él: sus temporadas se ven enteras y cosidas por arcos; los demás quedan suaves. «Toda la historia» los devuelve.
- **Tocar:** una portada abre su espina; una nota se despliega allí mismo; un año, mes o día se acerca. Lo vacío no se toca.
- **Atrás** (Esc, o el de Android) deshace el último paso y vuelve al mismo punto y acercamiento. Al volver de un libro, igual.
- **Leer** cuenta el mismo rato como relato: «Empezaste…», las notas, «Terminaste…».
- **Teclado:** flechas, Inicio y Fin, + − 0, Ctrl + ← / →, Tab e Intro. **Ratón:** pasar por una portada destaca lo suyo.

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
| Quitado de la biblioteca | Portada en papel de calco con la esquina doblada. Su espina se abre sin capítulos | «Un mapa de la niebla» |
| Leído antes, con fecha | Un tramo normal | Dos semanas y lo de antes |
| Con fecha aproximada | Trazo de puntos y «hacia 2021» o «entre 2015 y 2016». Solo se nombran años, nunca días | ídem |
| Sin fecha | En la cabeza, «De antes, sin fecha» | ídem |

En una nota, el símbolo dice la forma (lápiz, ficha, libro); en un tramo, el final. El color del libro acompaña, no es lo único que distingue.

## 4. Qué se recicla y qué es nuevo

**Se recicla tal cual:** `lienzoLibre` (arrastre, inercia, pellizco, rueda), `Hilera`, los símbolos, `LetraAMano`, la barra, el giro del teléfono, `‹ ›`, «Espina | Leer», la ficha desplegada y casi todos los estilos.

**Es nuevo:** la lógica del tiempo (`tiempo.ts`: temporadas y pliegues), el acomodo de portadas y notas (`dibujo.ts`) y la pantalla (`historia.ts`). Son código de prototipo, sin pruebas: una guía, no algo para copiar sin leer.

**Cambios en lo que ya existe,** listados en `construir.mjs`:
- `espina.ts`: el botón «Toda la historia» y avisar al cerrarse.
- `pez.ts`: las fichas no crecen hasta meterse debajo de ese botón.
- `styles.css`: los estilos de `#espina` tienen que servir también para `#historia` (mejor una clase común).

## 5. Los datos

**Ya alcanza con lo que hay:** `lecturas` (días por libro y dispositivo, desde la v0.2.1), `creadoEn` de cada nota, portada y `terminadoEn`. Un día cuenta si se leyó o si se escribió. Dos equipos el mismo día son un solo día. Una temporada nueva empieza tras 45 días sin abrir el libro.

**Falta guardar,** por orden de urgencia:

1. **Quién era un libro quitado.** Hoy `borrarLibro` conserva sus días y sus notas, pero borra la ficha: se pierden el título, el autor, el color y la portada en ese dispositivo. Si se subió a Drive, su ficha sigue allí, sin portada. Hay que dejar un recuerdo local con esos cuatro datos. **Cada libro que se quite antes de hacerlo queda sin nombre en la historia.**
2. **Más de una fecha de terminado.** `terminadoEn` guarda solo una. Al releer y volver a marcarlo, se pierde la primera. La relectura se sigue viendo por los días, pero no cuándo se terminó cada vez.
3. **Lo leído antes.** Un libro es hoy la huella de su EPUB, así que algo sin EPUB no cabe. Haría falta un registro aparte: título, autor, portada opcional, `cuando: { desde, hasta, aproximada }` o nada, y un recuerdo en una frase.

**Límites:** las portadas no viajan por Drive (salen del EPUB al descargarlo). En un equipo nuevo se verían como fichas con título hasta entonces. El mismo libro en dos EPUB distintos sale como dos.

**La app anterior:** en el repositorio solo encontré la migración del libro de la v0.1, que trajo su posición pero no sus días. No hay lecturas de ninguna otra app.

## 6. Rendimiento

- Las **cuentas** se hacen para toda la historia, solo al cambiar el acercamiento. El **dibujo** es solo lo visible: en pleno pellizco, la pantalla justa; quieto, algo más de media pantalla a cada lado.
- Las portadas no se rehacen, se mueven. Las barras de un mismo color van en un solo trazo. La letra a mano entra cuando el dibujo se queda quieto.

Medido en el PC (Chromium, 1280 × 800, 67 libros y 817 notas), a lo largo de un pellizco completo:

| | Habitual | Peor 5 % |
|---|---|---|
| Un paso, con la disposición del navegador | 10,5 ms | 27,7 ms |

Lo más que hubo a la vez en pantalla fueron 65 portadas, 18 fichas y 671 elementos. Con 4902 notas, las cuentas tomaron como mucho 4,3 ms (mediana). **En la tablet no está medido.** Si el PC fuera tres veces más rápido, un pellizco iría allí a unos 30 dibujos por segundo.

Para la app: leer del dispositivo solo las portadas que se ven, y guardar además una miniatura de unos 120 px para la vista de lejos.

## 7. Etapas

1. **La que ya sirve.** Primero, el recuerdo del libro quitado (§5.1). Después, la pestaña Historia con portadas, tramos, barras, pliegues, acercar y arrastrar, ‹ ›, atrás y abrir la espina de un libro.
   - Hoy esa espina solo existe con el libro abierto. Al principio se abre el libro por debajo, **sin que cuente como lectura ni mueva la posición**. Eso necesita su prueba.
2. **Las notas de cerca:** símbolos, fichas, letra a mano, ficha desplegada y «más notas».
3. **El camino de vuelta:** «Toda la historia» en la espina, los arcos y «Leer».
4. **Espina sin abrir el libro.** Guardar la lista de capítulos de cada libro la primera vez que se abre: su espina saldría al instante y el EPUB solo haría falta al entrar a un capítulo.
5. **Lo de antes** (§5.3) y las varias fechas de terminado (§5.2).

## 8. Lo que solo puede decidir Juan

1. **¿Plegar los meses sin libros, o verlos de su tamaño?** Recomiendo plegarlos.
2. **¿Qué quiere traer de antes?** De qué app, y si basta escribir a mano título y fecha aproximada. Recomiendo empezar a mano.

El nombre de la pestaña («Historia» en vez de «Registro») lo elegí yo; si no le gusta, se cambia.

## 9. Qué se comprobó

En el prototipo, con Chromium, no en la app:
- 320 vistas (cuatro combinaciones de historia y pantalla, diez acercamientos y ocho lugares cada una): cinco años en 1280 × 800, en teléfono tumbado (844 × 390) y de pie (390 × 780), y «lo de antes» en 1280 × 800. Ni portadas, ni fichas, ni símbolos, ni rótulos se pisan. Lo que está entero en pantalla recibe el toque en su centro.
- 24 pasos de recorrido, en PC y en teléfono de pie: tocar, flechas, teclado, pellizco, «Leer», libro quitado, ir y volver desde un libro. Al volver, el punto y el acercamiento son los mismos.
- La noche, a la vista.

**Sin comprobar:**
- la tablet y el teléfono reales, y dedos de verdad (el pellizco se simuló);
- la fluidez en Android;
- portadas reales, con formatos y colores distintos;
- un lector de pantalla;
- «Dos semanas» en el teléfono solo se miró, no se midió.

Las pruebas del proyecto no se ejecutaron.

**Áreas de toque:** los símbolos miden 32 × 58 px en la tablet y 26 × 48 en el teléfono; el ancho no llega a 48. Las portadas más pequeñas miden 56 × 84 y 41 × 62, con 5 px más alrededor.

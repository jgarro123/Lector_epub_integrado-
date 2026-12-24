# Símbolos de lo escrito a mano y paso de capítulo en la espina

Propuesta de diseño para §1 y §4 de `docs/espina-y-cuadernos.md` (2026-12-23).

**Cambio de Juan, 2026-12-24:** la gota pasa a ser un lápiz inclinado, solo su borde. Lo vigente está en `app/src/simbolos-espina.ts`; lo de abajo y el prototipo muestran la propuesta original.

**Verla:** `prototipo.html`, servido desde la raíz del repositorio (`python -m http.server 4311` y `/docs/espina-simbolos/prototipo.html`). Es la espina de verdad con estos cambios y un libro inventado; no hay nada redibujado aparte. Casos: libro normal, notas muy juntas y 52 capítulos, en claro y oscuro.

| Archivo | Qué es |
|---|---|
| `simbolos-espina.ts` | Los tres SVG y sus nombres accesibles. Para copiar a `app/src/` |
| `simbolos-espina.css` | Los estilos. Para copiar a `styles.css`, después de los de la espina |
| `propuesta.diff` | Los cambios que usa el prototipo en `pez.ts`, `espina.ts` y `core/mapa.ts`, sobre `b5c84d7`. Lo visual es la propuesta. La lógica (`manos` en el mapa, `pasar()`) es solo lo mínimo para verlo: decide quien la programa |
| `prototipo.js` | Compilado para el prototipo. No se copia ni se edita |

## 1. Los símbolos

**La gota de tinta dice «a mano». Lo que la rodea dice dónde está escrito.** Es la misma gota en que hoy termina la barra.

| Nota | Dibujo | Silueta |
|---|---|---|
| Suelta | La gota sola | Una mancha |
| Del capítulo | La gota en una ficha con pestaña, como la pestaña de la nota de capítulo | Un contorno |
| Del libro | El libro abierto y macizo, con la gota calada | Un bloque |

- Se distinguen por la forma y por cuánta tinta llevan, no por el color. Van siempre en `--tinta`, nunca en el color del subrayado: ese lo lleva la barra.
- Tamaño: 16 px en la tablet y el PC, 13 px en el teléfono y en los renglones (cabeza y pestaña). A 12 px aún se distinguen.
- No hace falta leyenda: el del libro aparece también junto a la fecha en «Cuaderno del libro», y el del capítulo, en la pestaña de su nota.

## 2. Dónde van

Desde la espina hacia fuera, **igual arriba y abajo**, cada cosa tiene su franja: **barra → símbolo → rótulo → ficha**. El rótulo es «Estás aquí» arriba y el número del capítulo abajo. Los dos se alejan un poco para dejar sitio al símbolo.

| Distancia a la espina | Teléfono | Tablet y PC |
|---|---|---|
| Punta de la barra (igual que hoy) | 23 | 34 |
| Símbolo | 26 a 39 | 37 a 53 |
| Rótulo | desde 41 | desde 56 |
| Fichas | 60 (hoy 52) | 86 (igual) |

- **Solo a mano:** barra y símbolo, sin ficha. **Con texto y letra:** ficha con el texto, y el símbolo en la barra.
- **Escrita en varios sitios:** un símbolo por sitio, en el orden suelta, capítulo, libro.
- Los símbolos se alternan arriba y abajo entre sí, como ya hacen las fichas. Los marcadores siguen colgando; si llevan letra, el símbolo va bajo la cinta.
- **Entrada sin pasaje (§3 de la especificación):** igual que una nota al margen, con el círculo hueco en la espina, y encima el símbolo de su cuaderno. Falta dibujarla en el prototipo.

### Muy juntos
1. Cada símbolo tiene una celda de 26 px en el teléfono y 32 en la tablet. Los que chocan se abren en abanico con `Hilera`, y un trazo corto une cada uno con su barra.
2. El que tendría que apartarse más de una celda **se queda en la gota pequeña de hoy**. Al acercar, se abre; si varias notas están en el mismo punto exacto, se ven al abrir el capítulo. Nada desaparece y nunca se pone un número.
3. Al acercar, ningún símbolo pasa de arriba abajo.

### Tocar
El botón va desde la barra hasta las fichas: 26 × 45 px en el teléfono y 32 × 60 en la tablet. **De ancho no llega a los 48 px habituales**: con 48 cabrían la mitad de los símbolos y habría muchos más en gota. Acercar los separa.

### La cabeza y la pestaña
- **Cabeza:** fecha, símbolo y, si lo hay, el texto, en el mismo renglón. El símbolo va siempre tras la fecha.
- **Pestaña de la nota de capítulo:** símbolo y texto si cabe. Nunca es más estrecha que el símbolo. En capítulos muy cortos se corre a la derecha para no pisar a la anterior, y su punteado se inclina.

## 3. Capítulo anterior y siguiente

**`‹ [Todo el libro] ›`**: las flechas abrazan el libro en pequeño, arriba a la izquierda, en una sola pieza. Pasar de capítulo es avanzar por esa línea, y ahí mismo se ve dónde se está.

- «Ir al capítulo» y «Espina | Leer» se quedan a la derecha, sin cambios.
- La miniatura mide siempre lo mismo, así que **las flechas no se mueven**: ni al cambiar de capítulo, ni en «Leer», ni mientras se prepara. En el teléfono es igual, y la pieza ocupa 222 px de 800.
- Cada flecha mide 48 × 48 px.
- En los extremos se apaga sin quitarse. Es `aria-disabled`, no `disabled`: así no se pierde el foco del teclado.
- Tras pasar, el foco sigue en la misma flecha: Intro repetido avanza. Para el atajo del PC propongo **Ctrl + ← / →**, porque las flechas solas mueven el dibujo. No está en el prototipo.
- El aviso dice «Abriendo el capítulo VII…», para saber por dónde se va al tocar rápido.
- «Leer» empieza debajo de los botones (64 px). Hoy el texto pasa por detrás, y con las flechas se notaría más.

## 4. Comprobado

En el prototipo, con Chromium, a 1280 × 800, 800 × 360 y 360 × 780, en los tres casos:
- Ningún símbolo se monta en otro, ni en el sello, los números, las fichas o la cabeza. Tampoco se montan las pestañas entre sí.
- Todos reciben el toque en su centro (en vertical, solo con «Notas muy juntas»).
- Al recorrer los 14 capítulos en «Espina» y en «Leer», con toques rápidos y lentos, todos los botones conservan su posición exacta (en el teléfono horizontal, «Leer» solo con un paso).

**No comprobado:** la tablet y el teléfono reales, y las pruebas del proyecto. En la copia usada para el prototipo, los tipos de `pez.ts`, `espina.ts` y `mapa.ts` no dan errores.

## 5. Para quien lo programe

- `espina-escrita.spec.ts` espera hoy los recortes y cuatro `.gota` en la vista general: hay que cambiarlo. Los recortes del nivel de capítulo no se tocan.
- El corte `trozo` y sus estilos (`.fichita.manuscrita`, `.corte-trozo`, `.fichita .a-mano`, `.cabeza .a-mano`) quedan sin uso en la espina.
- **Fallo que ya existía, encontrado al probar:** si la espina se cierra en horizontal, se gira el teléfono y se vuelve a abrir en vertical, el dibujo sale corrido a un lado. Al abrir, el navegador enfoca «Lista» cuando `.pantalla` aún tiene la medida anterior, y desplaza el diálogo (`scrollLeft` de 156 px). Lo vi en el prototipo, con el mismo `abrir()` de la app; no lo he reproducido en la app. Bastaría con poner a 0 el desplazamiento del diálogo al dibujar.

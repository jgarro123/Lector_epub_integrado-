// Dónde está la letra en una hoja escrita a mano. Casi siempre ocupa una parte de la página: en una
// ficha pequeña, enseñar la hoja entera sería enseñar papel en blanco. Solo cuentas, sin pantalla.

export interface Zona { x: number; y: number; ancho: number; alto: number }

/** Cuánto de la hoja se enseña. A lo ancho siempre cabe toda la letra. */
export interface Corte {
  ancho: number; // píxeles del dibujo
  alto: number; // alto máximo, en veces su propio ancho
  todas?: boolean; // todas las páginas, y no solo la primera
}

export const CORTES = {
  ficha: { ancho: 440, alto: 0.85 }, // capítulo abierto
  lista: { ancho: 480, alto: 0.42 }, // «Todas tus notas»: los primeros renglones, enteros
  leer: { ancho: 640, alto: Infinity, todas: true },
  hoja: { ancho: 1000, alto: Infinity, todas: true }, // ficha desplegada
} satisfies Record<string, Corte>;
export type NombreCorte = keyof typeof CORTES;

const DISTINTO = 36; // cuánto debe apartarse un píxel del papel para contar como tinta (de 0 a 255)

/** Qué filas de la imagen se miran: las de esa nota, si comparte la hoja con otras. */
export interface Franja { desde: number; hasta: number }

/**
 * La zona escrita y si el papel es claro. El papel es el color que más se repite. Una fila o columna
 * casi llena es un renglón o un margen impreso, no letra. Si no se distingue, vale la franja entera y
 * `vacia` lo dice. El papel se busca en toda la hoja: una franja estrecha podría ser casi todo tinta.
 */
export function zonaConTinta(pixeles: ArrayLike<number>, ancho: number, alto: number,
  { desde, hasta }: Franja = { desde: 0, hasta: alto }): { zona: Zona; claro: boolean; vacia: boolean } {
  const veces = new Map<number, number>();
  const cubo = (i: number) => (pixeles[i] >> 4) << 8 | (pixeles[i + 1] >> 4) << 4 | pixeles[i + 2] >> 4;
  for (let i = 0; i < ancho * alto * 4; i += 4) veces.set(cubo(i), (veces.get(cubo(i)) ?? 0) + 1);
  const papel = [...veces].reduce((a, b) => b[1] > a[1] ? b : a, [0xfff, 0])[0];
  const [r, g, b] = [papel >> 8, papel >> 4 & 15, papel & 15].map(v => v * 16 + 8);
  const claro = 0.3 * r + 0.59 * g + 0.11 * b > 128;

  const filas = new Array<number>(alto).fill(0), columnas = new Array<number>(ancho).fill(0);
  const tinta = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const i = (y * ancho + x) * 4;
    const lejos = Math.max(Math.abs(pixeles[i] - r), Math.abs(pixeles[i + 1] - g), Math.abs(pixeles[i + 2] - b));
    if (lejos > DISTINTO) { tinta[y * ancho + x] = 1; filas[y]++; columnas[x]++; }
  }
  let x0 = ancho, x1 = -1, y0 = alto, y1 = -1, total = 0;
  for (let y = desde; y < hasta; y++) {
    if (filas[y] > ancho * 0.7) continue;
    for (let x = 0; x < ancho; x++) {
      if (!tinta[y * ancho + x] || columnas[x] > alto * 0.7) continue;
      total++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  if (total < 3) return { zona: { x: 0, y: desde, ancho, alto: hasta - desde }, claro, vacia: true };
  return { zona: { x: x0, y: y0, ancho: x1 - x0 + 1, alto: y1 - y0 + 1 }, claro, vacia: false };
}

// Las notas pone una raya de lado a lado encima de cada etiqueta, para separarla de la nota anterior.
// Está dentro de esta distancia, en partes del ancho de la hoja, y no es de quien escribió arriba.
const RAYA_SIGUIENTE = 0.04;

/**
 * La ventana de hoja que se enseña alrededor de un cuadrito: media página de ancho, con él en el centro.
 * Cerca de un borde o de otra nota se corre, sin salirse. No se mira dónde hay letra: el cuadrito puede
 * señalar una foto o un sitio en blanco, y su propia flecha ya parecería letra.
 */
export function recortarAlrededor(cuadro: Zona, ancho: number, alto: number, corte: Corte,
  { desde, hasta }: Franja = { desde: 0, hasta: alto }) {
  // Los límites nunca lo parten, aunque toque la raya de la etiqueta siguiente.
  const techo = Math.min(desde, cuadro.y);
  const suelo = Math.max(hasta < alto ? hasta - RAYA_SIGUIENTE * ancho : hasta, Math.min(alto, cuadro.y + cuadro.alto));
  const w = ancho * 0.5;
  // El mismo alto en «Leer» y en la ficha desplegada: entera, repetiría la nota donde está puesto.
  const h = Math.max(1, Math.min(suelo - techo, w * Math.min(corte.alto, CORTES.ficha.alto)));
  const centrar = (centro: number, tamano: number, minimo: number, maximo: number) =>
    Math.max(minimo, Math.min(maximo - tamano, centro - tamano / 2));
  return {
    x: centrar(cuadro.x + cuadro.ancho / 2, w, 0, ancho), y: centrar(cuadro.y + cuadro.alto / 2, h, techo, suelo),
    ancho: w, alto: h, sigueAbajo: false,
  };
}

/** El rectángulo de la página que se enseña, y si por abajo quedó letra fuera. */
export function recortarHoja(zona: Zona, ancho: number, alto: number, corte: Corte,
  { desde, hasta }: Franja = { desde: 0, hasta: alto }) {
  const aire = ancho * 0.03;
  // Una palabra suelta no debe verse gigante: nunca se acerca más que a media página.
  const w = Math.min(ancho, Math.max(ancho * (corte.todas ? 1 : 0.5), zona.ancho + 2 * aire));
  const x = Math.max(0, Math.min(ancho - w, zona.x - aire));
  const y = Math.max(desde, zona.y - aire);
  // Junto a la etiqueta siguiente se quita el aire de abajo, nunca la letra: si se escribió hasta
  // pegarse a ella, se enseña todo.
  const letra = zona.y + zona.alto;
  const pie = hasta < alto ? Math.max(Math.min(hasta, letra + 1), hasta - RAYA_SIGUIENTE * ancho) : hasta;
  const h = Math.min(pie - y, zona.alto + 2 * aire, w * corte.alto);
  return { x, y, ancho: w, alto: h, sigueAbajo: zona.y + zona.alto > y + h };
}

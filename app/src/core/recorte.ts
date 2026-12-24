// Dónde está la letra en una hoja escrita a mano. Casi siempre ocupa una parte de la página: en una
// ficha pequeña, enseñar la hoja entera sería enseñar papel en blanco. Solo cuentas, sin pantalla.

export interface Zona { x: number; y: number; ancho: number; alto: number }

/** Cuánto de la hoja se enseña. Las medidas son partes del ancho de la página. */
export interface Corte {
  ancho: number; // píxeles del dibujo
  parte: number; // hasta qué parte del ancho de la página
  alto: number; // alto máximo, en veces su propio ancho
  todas?: boolean; // todas las páginas, y no solo la primera
}

export const CORTES = {
  trozo: { ancho: 340, parte: 0.5, alto: 0.6 }, // fichita: el comienzo, a un tamaño que se reconozca
  ficha: { ancho: 440, parte: 1, alto: 0.85 }, // capítulo abierto
  lista: { ancho: 480, parte: 1, alto: 0.42 }, // «Todas tus notas»: los primeros renglones, enteros
  leer: { ancho: 640, parte: 1, alto: Infinity, todas: true },
  hoja: { ancho: 1000, parte: 1, alto: Infinity, todas: true }, // ficha desplegada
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

/** El rectángulo de la página que se enseña, y si por la derecha o por abajo quedó letra fuera. */
export function recortarHoja(zona: Zona, ancho: number, alto: number, corte: Corte,
  { desde, hasta }: Franja = { desde: 0, hasta: alto }) {
  const aire = ancho * 0.03;
  // Una palabra suelta no debe verse gigante: nunca se acerca más que a media página.
  const w = Math.min(corte.parte * ancho, Math.max(ancho * (corte.todas ? 1 : 0.5), zona.ancho + 2 * aire));
  const x = Math.max(0, Math.min(ancho - w, zona.x - aire));
  const y = Math.max(desde, zona.y - aire);
  const h = Math.min(hasta - y, zona.alto + 2 * aire, w * corte.alto);
  return { x, y, ancho: w, alto: h, sigueDerecha: zona.x + zona.ancho > x + w, sigueAbajo: zona.y + zona.alto > y + h };
}

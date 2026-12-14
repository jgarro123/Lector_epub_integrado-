// El color de cada libro: el dominante de su portada o, si no tiene, uno estable derivado de su huella.
// Lo usan la biblioteca y, más adelante, «el registro» (la franja de cada libro en su año).

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");

/**
 * Color dominante de una imagen, a partir de sus píxeles RGBA (como los da un canvas).
 * Agrupa colores parecidos y devuelve el promedio del grupo más grande, ignorando los casi
 * blancos, casi negros y transparentes (márgenes y letras de la portada).
 */
export function colorDominante(pixeles: Uint8ClampedArray): string | undefined {
  const grupos = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < pixeles.length; i += 4) {
    const [r, g, b, a] = [pixeles[i], pixeles[i + 1], pixeles[i + 2], pixeles[i + 3]];
    if (a < 128) continue;
    const maximo = Math.max(r, g, b);
    const minimo = Math.min(r, g, b);
    if (maximo < 30 || minimo > 225) continue; // casi negro o casi blanco
    const clave = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4); // 16 niveles por canal
    const grupo = grupos.get(clave) ?? { n: 0, r: 0, g: 0, b: 0 };
    grupo.n++;
    grupo.r += r;
    grupo.g += g;
    grupo.b += b;
    grupos.set(clave, grupo);
  }
  let mayor: { n: number; r: number; g: number; b: number } | undefined;
  for (const grupo of grupos.values()) if (!mayor || grupo.n > mayor.n) mayor = grupo;
  if (!mayor) return undefined;
  return `#${hex2(mayor.r / mayor.n)}${hex2(mayor.g / mayor.n)}${hex2(mayor.b / mayor.n)}`;
}

/** Color estable para un libro sin portada: el tono sale de los primeros caracteres de su huella. */
export function colorDesdeId(libroId: string): string {
  const tono = parseInt(libroId.slice(0, 4), 16) % 360;
  return hslAHex(tono, 0.45, 0.55);
}

function hslAHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${hex2(f(0) * 255)}${hex2(f(8) * 255)}${hex2(f(4) * 255)}`;
}

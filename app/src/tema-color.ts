// Aritmética de colores del motor de temas (tema.ts): mezclar y medir contraste.
// (No confundir con core/color.ts, que calcula el color de cada libro a partir de su portada.)
// Sin pantalla ni navegador: son funciones puras, fáciles de probar.
//
// Por qué OKLab: mezclar en RGB "ensucia" los colores (rojo + verde da un marrón apagado).
// OKLab es un espacio de color pensado para que las distancias se parezcan a lo que percibe
// el ojo, así que una mezcla al 50 % se ve realmente "a medio camino".

/** Un color en sRGB, con cada canal entre 0 y 1. */
interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Convierte "#rgb" o "#rrggbb" en sus tres canales. Lanza un error si el texto no es un color. */
export function leerHex(hex: string): Rgb {
  const limpio = hex.trim().replace(/^#/, "");
  const largo = limpio.length === 3 ? limpio.replace(/./g, (c) => c + c) : limpio;
  if (!/^[0-9a-f]{6}$/i.test(largo)) throw new Error(`Color no válido: «${hex}»`);
  const n = parseInt(largo, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

/** Escribe un color como "#rrggbb" (minúsculas), recortando los canales que se salgan de 0–1. */
export function escribirHex({ r, g, b }: Rgb): string {
  const canal = (x: number) =>
    Math.round(Math.min(1, Math.max(0, x)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${canal(r)}${canal(g)}${canal(b)}`;
}

// sRGB guarda la luz "comprimida" (gamma). Para hacer cuentas hay que pasarla a luz lineal y volver.
const aLineal = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const aGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055);

// Matrices de Björn Ottosson (2020), autor de OKLab.
function aOklab({ r, g, b }: Rgb): [number, number, number] {
  const [R, G, B] = [aLineal(r), aLineal(g), aLineal(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function deOklab([L, a, b]: [number, number, number]): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: aGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: aGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: aGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

/**
 * Mezcla dos colores en OKLab. `proporcion` es cuánto hay de `b`: 0 devuelve `a`, 1 devuelve `b`.
 * Equivale a `color-mix(in oklab, a, b proporcion)` de CSS.
 */
export function mezclar(a: string, b: string, proporcion: number): string {
  const [x, y] = [aOklab(leerHex(a)), aOklab(leerHex(b))];
  const t = Math.min(1, Math.max(0, proporcion));
  return escribirHex(deOklab([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as [number, number, number]));
}

/** Luminancia relativa según las pautas de accesibilidad WCAG (0 = negro, 1 = blanco). */
export function luminancia(hex: string): number {
  const { r, g, b } = leerHex(hex);
  return 0.2126 * aLineal(r) + 0.7152 * aLineal(g) + 0.0722 * aLineal(b);
}

/**
 * Contraste WCAG entre dos colores: de 1 (iguales) a 21 (negro sobre blanco).
 * Referencias: 4,5 es el mínimo para texto normal; 7, el nivel alto (AAA) para leer mucho rato;
 * 3, el mínimo para bordes y elementos gráficos.
 */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Devuelve `color` o, si no se lee bien sobre todos los `fondos`, el mismo color
 * oscurecido (fondos claros) o aclarado (fondos oscuros) lo justo para alcanzar `minimo`.
 * Conserva el tono: un rojo sigue siendo rojo, solo más profundo o más luminoso.
 */
export function asegurarContraste(color: string, fondos: string[], minimo: number): string {
  const peor = (c: string) => Math.min(...fondos.map((f) => contraste(c, f)));
  if (peor(color) >= minimo) return color;
  const fondoMedio = fondos.reduce((s, f) => s + luminancia(f), 0) / fondos.length;
  const extremo = fondoMedio > 0.18 ? "#000000" : "#ffffff";
  for (let t = 0.02; t <= 1; t += 0.02) {
    const candidato = mezclar(color, extremo, t);
    if (peor(candidato) >= minimo) return candidato;
  }
  return extremo;
}

// Catálogo de letras para leer (panel «Aa»). Todas son libres (SIL Open Font License),
// vienen de Fontsource y van empaquetadas con la app: funcionan sin internet.
//
// ¿Cómo añadir una letra nueva? Se instala su paquete de Fontsource (npm install), se importan
// aquí sus archivos .woff2 con «?url» y se añade una entrada a CATALOGO. Las pruebas
// (tipografia.test.ts) comprueban que tenga redonda y cursiva. Hay que avisar a Las notas: escribe las
// citas de los cuadernos con estas mismas letras y las reconoce por su `id`, que ya no se puede cambiar.
//
// Solo se empaqueta el alfabeto latino básico (sirve para español, con tildes, ñ, ¿ y ¡):
// así cada letra pesa poco. Newsreader, la predeterminada, trae además el latino extendido.

import newsreaderN from "@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2?url";
import newsreaderI from "@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2?url";
import newsreaderExtN from "@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-normal.woff2?url";
import newsreaderExtI from "@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-italic.woff2?url";
import literataN from "@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2?url";
import literataI from "@fontsource-variable/literata/files/literata-latin-opsz-italic.woff2?url";
import sourceN from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2?url";
import sourceI from "@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-italic.woff2?url";
import garamondN from "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url";
import garamondI from "@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-italic.woff2?url";
import crimsonN from "@fontsource-variable/crimson-pro/files/crimson-pro-latin-wght-normal.woff2?url";
import crimsonI from "@fontsource-variable/crimson-pro/files/crimson-pro-latin-wght-italic.woff2?url";
import spectral400 from "@fontsource/spectral/files/spectral-latin-400-normal.woff2?url";
import spectral400I from "@fontsource/spectral/files/spectral-latin-400-italic.woff2?url";
import spectral700 from "@fontsource/spectral/files/spectral-latin-700-normal.woff2?url";
import spectral700I from "@fontsource/spectral/files/spectral-latin-700-italic.woff2?url";
import alegreyaN from "@fontsource-variable/alegreya/files/alegreya-latin-wght-normal.woff2?url";
import alegreyaI from "@fontsource-variable/alegreya/files/alegreya-latin-wght-italic.woff2?url";
import caslon400 from "@fontsource/libre-caslon-text/files/libre-caslon-text-latin-400-normal.woff2?url";
import caslon400I from "@fontsource/libre-caslon-text/files/libre-caslon-text-latin-400-italic.woff2?url";
import caslon700 from "@fontsource/libre-caslon-text/files/libre-caslon-text-latin-700-normal.woff2?url";
import gentium400 from "@fontsource/gentium-book-plus/files/gentium-book-plus-latin-400-normal.woff2?url";
import gentium400I from "@fontsource/gentium-book-plus/files/gentium-book-plus-latin-400-italic.woff2?url";
import gentium700 from "@fontsource/gentium-book-plus/files/gentium-book-plus-latin-700-normal.woff2?url";
import gentium700I from "@fontsource/gentium-book-plus/files/gentium-book-plus-latin-700-italic.woff2?url";
import plex400 from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.woff2?url";
import plex400I from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-italic.woff2?url";
import plex700 from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-700-normal.woff2?url";
import plex700I from "@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-700-italic.woff2?url";
import atkinsonN from "@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2?url";
import atkinsonI from "@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-italic.woff2?url";

/** Un archivo de la letra: redonda o cursiva, y qué pesos cubre ("400" o, si es variable, "200 900"). */
export interface Cara {
  url: string;
  estilo: "normal" | "italic";
  peso: string;
  rango?: string; // unicode-range: qué caracteres trae este archivo
}

export interface FuenteLectura {
  id: string;
  nombre: string;
  nota: string; // una línea para el panel: de dónde viene o para qué es buena
  respaldo: "serif" | "sans-serif";
  variable: boolean; // si admite cualquier grosor (las estáticas solo traen normal y negrita)
  pesoMinimo: number; // algunas variables no bajan de 400
  caras: Cara[];
}

// Rangos de caracteres (los mismos que declara Fontsource).
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

// Atajos para escribir el catálogo sin repetir tanto.
const variable = (normal: string, cursiva: string, pesos: string): Cara[] => [
  { url: normal, estilo: "normal", peso: pesos, rango: LATIN },
  { url: cursiva, estilo: "italic", peso: pesos, rango: LATIN },
];
const estatica = (caras: [string, "normal" | "italic", string][]): Cara[] =>
  caras.map(([url, estilo, peso]) => ({ url, estilo, peso, rango: LATIN }));

export const CATALOGO: FuenteLectura[] = [
  {
    id: "newsreader",
    nombre: "Newsreader",
    nota: "Editorial, con tamaño óptico. La de la casa",
    respaldo: "serif",
    variable: true,
    pesoMinimo: 200,
    caras: [
      ...variable(newsreaderN, newsreaderI, "200 800"),
      { url: newsreaderExtN, estilo: "normal", peso: "200 800", rango: LATIN_EXT },
      { url: newsreaderExtI, estilo: "italic", peso: "200 800", rango: LATIN_EXT },
    ],
  },
  { id: "literata", nombre: "Literata", nota: "La de Google Play Libros, hecha para leer libros en pantalla", respaldo: "serif", variable: true, pesoMinimo: 200, caras: variable(literataN, literataI, "200 900") },
  { id: "source-serif", nombre: "Source Serif 4", nota: "Sobria y muy clara, de Adobe", respaldo: "serif", variable: true, pesoMinimo: 200, caras: variable(sourceN, sourceI, "200 900") },
  { id: "eb-garamond", nombre: "EB Garamond", nota: "Garamond clásica, del siglo XVI. Pide tamaño grande", respaldo: "serif", variable: true, pesoMinimo: 400, caras: variable(garamondN, garamondI, "400 800") },
  { id: "crimson", nombre: "Crimson Pro", nota: "De libro antiguo, más ligera", respaldo: "serif", variable: true, pesoMinimo: 200, caras: variable(crimsonN, crimsonI, "200 900") },
  {
    id: "spectral",
    nombre: "Spectral",
    nota: "Elegante y fina, pensada para pantalla",
    respaldo: "serif",
    variable: false,
    pesoMinimo: 400,
    caras: estatica([[spectral400, "normal", "400"], [spectral400I, "italic", "400"], [spectral700, "normal", "700"], [spectral700I, "italic", "700"]]),
  },
  { id: "alegreya", nombre: "Alegreya", nota: "Caligráfica y viva, de una diseñadora argentina", respaldo: "serif", variable: true, pesoMinimo: 400, caras: variable(alegreyaN, alegreyaI, "400 900") },
  {
    id: "caslon",
    nombre: "Libre Caslon",
    nota: "La de los libros ingleses del siglo XVIII",
    respaldo: "serif",
    variable: false,
    pesoMinimo: 400,
    caras: estatica([[caslon400, "normal", "400"], [caslon400I, "italic", "400"], [caslon700, "normal", "700"]]),
  },
  {
    id: "gentium",
    nombre: "Gentium Book",
    nota: "Muy legible, con los acentos de muchos idiomas",
    respaldo: "serif",
    variable: false,
    pesoMinimo: 400,
    caras: estatica([[gentium400, "normal", "400"], [gentium400I, "italic", "400"], [gentium700, "normal", "700"], [gentium700I, "italic", "700"]]),
  },
  {
    id: "plex-serif",
    nombre: "IBM Plex Serif",
    nota: "Hermana de la letra de la interfaz",
    respaldo: "serif",
    variable: false,
    pesoMinimo: 400,
    caras: estatica([[plex400, "normal", "400"], [plex400I, "italic", "400"], [plex700, "normal", "700"], [plex700I, "italic", "700"]]),
  },
  { id: "atkinson", nombre: "Atkinson Hyperlegible", nota: "Sin serifa, diseñada para baja visión", respaldo: "sans-serif", variable: true, pesoMinimo: 200, caras: variable(atkinsonN, atkinsonI, "200 800") },
];

export const FUENTE_PREDETERMINADA = "newsreader";

/** Busca una letra por id; si no existe (por ejemplo, la quitamos del catálogo), la predeterminada. */
export function buscarFuente(id: string | undefined): FuenteLectura {
  return CATALOGO.find((f) => f.id === id) ?? CATALOGO[0];
}

/** Nombre de familia CSS propio de cada letra («Lectura Literata»), para no chocar con otros. */
export function familiaCss(f: FuenteLectura): string {
  return `"Lectura ${f.nombre}"`;
}

/** La pila completa para font-family: la letra elegida y, si falta, una parecida del sistema. */
export function pilaCss(f: FuenteLectura): string {
  return f.respaldo === "serif" ? `${familiaCss(f)}, Georgia, serif` : `${familiaCss(f)}, system-ui, sans-serif`;
}

/**
 * Declaraciones @font-face de unas letras, con direcciones absolutas.
 * Se usan dos veces: en la página principal (para las muestras del panel) y dentro del libro,
 * porque cada capítulo de foliate es un documento aparte que no ve las fuentes de la app.
 */
export function cssFuentes(fuentes: FuenteLectura[], base: string = location.href): string {
  return fuentes
    .flatMap((f) =>
      f.caras.map(
        (c) => `@font-face {
  font-family: ${familiaCss(f)}; font-style: ${c.estilo}; font-weight: ${c.peso}; font-display: swap;
  src: url("${new URL(c.url, base).href}") format("woff2");${c.rango ? ` unicode-range: ${c.rango};` : ""}
}`,
      ),
    )
    .join("\n");
}

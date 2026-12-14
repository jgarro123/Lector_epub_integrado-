// Tipografías de MI lector, empaquetadas con la app: funcionan sin internet.
// Son libres (licencia SIL Open Font License) y vienen de los paquetes de Fontsource.
//
// - IBM Plex Mono: «el archivo» (biblioteca, barras, paneles). Una máquina de escribir limpia.
// - Newsreader: «la página» (el texto del libro). Una serif hecha para leer en pantalla,
//   con tamaño óptico: a cuerpo pequeño engrosa los trazos y a cuerpo grande los afina.
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/400-italic.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";

// Los archivos de Newsreader, como URL, para el libro (ver estilosLibro).
import latinNormal from "@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2?url";
import latinCursiva from "@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2?url";
import extNormal from "@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-normal.woff2?url";
import extCursiva from "@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-italic.woff2?url";

export const FUENTE_ARCHIVO = `"IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace`;
export const FUENTE_PAGINA = `"Newsreader Variable", Newsreader, Georgia, "Times New Roman", serif`;

// Rangos de caracteres de cada archivo (los mismos que declara Fontsource).
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

/**
 * Declaraciones @font-face de Newsreader para inyectarlas DENTRO del libro.
 * Cada capítulo de foliate vive en su propio documento (un iframe), que no ve las fuentes
 * de la página principal: hay que declarárselas otra vez, con direcciones absolutas.
 */
export function cssFuentesLibro(base: string = location.href): string {
  const cara = (url: string, estilo: string, rango: string) => `@font-face {
  font-family: "Newsreader Variable"; font-style: ${estilo}; font-weight: 200 800; font-display: swap;
  src: url("${new URL(url, base).href}") format("woff2-variations"); unicode-range: ${rango};
}`;
  return [
    cara(latinNormal, "normal", LATIN),
    cara(extNormal, "normal", LATIN_EXT),
    cara(latinCursiva, "italic", LATIN),
    cara(extCursiva, "italic", LATIN_EXT),
  ].join("\n");
}

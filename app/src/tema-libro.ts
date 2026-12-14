// Cómo se tiñe el texto del libro con el tema (ver docs/diseno.md, «La página»).
// foliate inyecta este CSS en cada capítulo con renderer.setStyles().
import { temaActual, type Modo, type Tokens } from "./tema";
import { FUENTE_PAGINA } from "./fuentes";
import { asegurarContraste, mezclar } from "./tema-color";

/**
 * CSS para el interior del libro.
 *
 * Decisión: «la página es nuestra». El texto corrido usa Newsreader y los colores del tema,
 * aunque el EPUB traiga los suyos: así todos los libros se leen igual de cómodos, sobre todo
 * de noche. Se respetan el código (pre, code) y las imágenes. Si algún día hace falta,
 * se añadirá un ajuste «respetar la tipografía del libro».
 *
 * @param fuentes declaraciones @font-face (ver cssFuentesLibro); el libro no ve las de la app.
 */
export function estilosLibro(tokens: Tokens, modo: Modo, fuentes = ""): string {
  const seleccion = mezclar(tokens.papel, tokens.acento, modo === "claro" ? 0.22 : 0.35);
  return `${fuentes}
html {
  color-scheme: ${modo === "claro" ? "light" : "dark"};
  background: ${tokens.papel} !important;
  color: ${tokens.tinta} !important;
  font-family: ${FUENTE_PAGINA};
  font-optical-sizing: auto;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}
/* El texto corrido hereda la letra y el color del tema, venga lo que venga en el EPUB. */
body, p, div, span, li, dd, dt, blockquote, td, th, h1, h2, h3, h4, h5, h6, em, i, b, strong, small, cite, a {
  font-family: inherit !important;
  color: inherit !important;
  background-color: transparent !important;
}
/* Texto claro sobre fondo oscuro parece más grueso (irradiación): de noche se adelgaza un poco. */
body { font-weight: ${modo === "claro" ? 400 : 370}; }
p, li, blockquote, dd { line-height: 1.55; hyphens: auto; -webkit-hyphens: auto; }
h1, h2, h3, h4 { line-height: 1.2; font-weight: 500; }
a:link, a:visited { color: ${tokens.apoyo} !important; text-decoration-thickness: 1px; text-underline-offset: 3px; }
pre, code, kbd, samp { font-family: "IBM Plex Mono", ui-monospace, monospace !important; font-size: 0.88em; }
hr { border: 0; border-top: 1px solid ${tokens.borde}; }
::selection { background: ${seleccion}; color: inherit; }
/* Imágenes de noche: un poco menos brillantes, para no deslumbrar. */
${modo === "oscuro" ? "img, svg { filter: brightness(0.88); }" : ""}
`;
}

/**
 * Color con que se dibuja una marca de LÍNEA u ONDULADO.
 * Un amarillo de resaltador sirve como fondo, pero como línea fina sobre papel claro casi no
 * se ve: aquí se oscurece (o, de noche, se aclara) lo justo para que el trazo destaque (≥ 3:1).
 * El color guardado en la nota no cambia: solo cómo se dibuja.
 */
export function trazoLegible(color: string, papel: string): string {
  return asegurarContraste(color, [papel], 3);
}

/** trazoLegible con el papel del tema que esté puesto. */
export function colorDeTrazo(color: string): string {
  const papel = temaActual()?.tokens.papel;
  return papel ? trazoLegible(color, papel) : color;
}

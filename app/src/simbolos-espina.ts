// Los tres símbolos de lo escrito a mano en la espina. El lápiz dice «a mano»; lo que lo rodea
// dice dónde está escrito. Es solo su borde, sin relleno (Juan, 2026-12-24). Se distinguen por la silueta:
// un lápiz suelto, una ficha y un bloque.
// Van con el color del texto (currentColor), nunca con los colores de los subrayados.

// Dónde puede estar la letra y en qué orden se ponen lo decide core/cuadernos.ts.
import type { Destino } from "./core/cuadernos";

const DIBUJO: Record<Destino, string> = {
  // El lápiz solo, inclinado.
  suelta: '<path class="contorno lapiz" d="M9.81 1.09A1.08 1.08 0 0 1 11.31 .82L13.61 2.44A1.08 1.08 0 0 1 13.88 3.94L7.93 12.43L3.29 14.72L3.86 9.58ZM8.44 3.04L12.51 5.89"/>',
  // El lápiz en una ficha con su pestaña, como la de la nota de capítulo.
  capitulo: '<path class="contorno" d="M2 2H7.4L9 4.4H14V14.2H2Z"/>' +
    '<path class="contorno lapiz menor" d="M8.97 5.79A.58 .58 0 0 1 9.78 5.65L11.01 6.51A.58 .58 0 0 1 11.16 7.32L7.96 11.88L5.47 13.11L5.78 10.35Z"/>',
  // El libro abierto, macizo, con el borde del lápiz calado (evenodd: por el hueco se ve el fondo que haya).
  libro: '<path fill-rule="evenodd" d="M8 3.4C6.2 2 3.6 1.6.6 1.8V13C3.6 12.8 6.2 13.2 8 14.6C9.8 13.2 12.4 12.8 15.4 13V1.8C12.4 1.6 9.8 2 8 3.4Z' +
    'M8.81 3.79A.81 .81 0 0 1 9.93 3.59L11.76 4.88A.81 .81 0 0 1 11.96 6L8.3 11.24L4.7 13.01L5.14 9.03Z' +
    'M9.41 4.67A.19 .19 0 0 1 9.67 4.63L10.88 5.48A.19 .19 0 0 1 10.93 5.74L7.62 10.45L5.89 11.31L6.11 9.39Z"/>',
};

const NOMBRE: Record<Destino, string> = {
  suelta: "Nota suelta, escrita a mano",
  capitulo: "Nota del capítulo, escrita a mano",
  libro: "Nota del libro, escrita a mano",
};

/** Lo que lee un lector de pantalla. Con la cita, para no oír diez veces lo mismo. */
export const nombreDeMano = (mano: Destino, cita = "") => {
  const corta = cita.length > 60 ? cita.slice(0, 59).trimEnd() + "…" : cita;
  return NOMBRE[mano] + (corta ? `: «${corta}»` : "");
};

/** Solo el dibujo. El nombre va en el botón; donde no hay botón propio (la cabeza), se pasa aquí. */
export const simbolo = (mano: Destino, nombre = "") =>
  `<svg class="mano" viewBox="0 0 16 16" ${nombre ? `role="img" aria-label="${nombre}"` : 'aria-hidden="true"'}>${DIBUJO[mano]}</svg>`;

// Los tres símbolos de lo escrito a mano en la espina. La gota de tinta dice «a mano»; lo que la
// rodea dice dónde está escrito. Se distinguen por la silueta: una mancha, un contorno y un bloque.
// Van con el color del texto (currentColor), nunca con los colores de los subrayados.

/** Dónde está la letra. El orden también es el orden en que se ponen cuando un pasaje tiene varias. */
export const MANOS = ["suelta", "capitulo", "libro"] as const;
export type Mano = typeof MANOS[number];

const DIBUJO: Record<Mano, string> = {
  // La gota sola.
  suelta: '<path d="M8 1C8 1 3.4 8.3 3.4 10.4A4.6 4.6 0 0 0 12.6 10.4C12.6 8.3 8 1 8 1Z"/>',
  // La gota en una ficha con su pestaña, como la de la nota de capítulo.
  capitulo: '<path class="contorno" d="M2 2H7.4L9 4.4H14V14.2H2Z"/>' +
    '<path d="M8 5.6C8 5.6 5.7 9.1 5.7 10.1A2.3 2.3 0 0 0 10.3 10.1C10.3 9.1 8 5.6 8 5.6Z"/>',
  // El libro abierto, macizo, con la gota calada (evenodd: por el hueco se ve el fondo que haya).
  libro: '<path fill-rule="evenodd" d="M8 3.4C6.2 2 3.6 1.6.6 1.8V13C3.6 12.8 6.2 13.2 8 14.6C9.8 13.2 12.4 12.8 15.4 13V1.8C12.4 1.6 9.8 2 8 3.4Z' +
    'M8 4.8C8 4.8 5.7 8.4 5.7 9.5A2.3 2.3 0 0 0 10.3 9.5C10.3 8.4 8 4.8 8 4.8Z"/>',
};

const NOMBRE: Record<Mano, string> = {
  suelta: "Nota suelta, escrita a mano",
  capitulo: "Nota del capítulo, escrita a mano",
  libro: "Nota del libro, escrita a mano",
};

/** Lo que lee un lector de pantalla. Con la cita, para no oír diez veces lo mismo. */
export const nombreDeMano = (mano: Mano, cita = "") => {
  const corta = cita.length > 60 ? cita.slice(0, 59).trimEnd() + "…" : cita;
  return NOMBRE[mano] + (corta ? `: «${corta}»` : "");
};

/** Solo el dibujo. El nombre va en el botón; donde no hay botón propio (la cabeza), se pasa aquí. */
export const simbolo = (mano: Mano, nombre = "") =>
  `<svg class="mano" viewBox="0 0 16 16" ${nombre ? `role="img" aria-label="${nombre}"` : 'aria-hidden="true"'}>${DIBUJO[mano]}</svg>`;

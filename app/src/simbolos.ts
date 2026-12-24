// El símbolo de lo escrito a mano en la vista general de la espina (docs/espina-y-cuadernos.md §1).
// Allí solo se dice que hay algo y dónde vive; lo que dice se lee al abrir el capítulo.
//
// PROVISIONAL: los dibujos los cierra la sesión de diseño. Basta con cambiar DIBUJOS. Se distinguen
// por la forma y no por el color, van en una cuadrícula de 16 × 16 y toman el color del texto.
import type { Destino } from "./core/cuadernos";

const DIBUJOS: Record<Destino, string> = {
  // Un papelito con la esquina doblada
  suelta: '<path d="M3 3h10v7l-3 3H3z M13 10h-3v3"/>',
  // Una hoja con su título arriba
  capitulo: '<path d="M4 1.5h8v13H4z M6 4.5h4"/>',
  // Un libro abierto
  libro: '<path d="M8 4C6 2.5 3.5 2.5 1.5 3v10c2-.5 4.5-.5 6.5 1 2-1.5 4.5-1.5 6.5-1V3C12.5 2.5 10 2.5 8 4z M8 4v10"/>',
};

const NOMBRES: Record<Destino, string> = {
  suelta: "Nota suelta", capitulo: "Nota de capítulo", libro: "Nota del libro",
};

export const nombreEscrito = (lugar: Destino) => NOMBRES[lugar] + ", escrita a mano";

/** El dibujo, con su nombre para quien no lo ve. */
export function simboloEscrito(lugar: Destino): string {
  return `<svg class="simbolo" data-lugar="${lugar}" viewBox="0 0 16 16" role="img" aria-label="${nombreEscrito(lugar)}">${DIBUJOS[lugar]}</svg>`;
}

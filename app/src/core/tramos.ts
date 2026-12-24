// Qué parte de un cuaderno a mano es de cada nota (docs/espina-y-cuadernos.md §2). No se adivina
// mirando la tinta: se sabe dónde está la etiqueta de cada enlace, y ella es el límite. Una raya
// trazada a mano no cambia nada; mover la etiqueta, sí.
import type { EnlaceEscrito, PaginaEscrita } from "./escritas";

/** Una franja de una página, de borde a borde. Las medidas van de 0 a 1 del alto de su imagen. */
export interface TramoEscrito {
  paginaId: string;
  marca: string;
  desde: number;
  hasta: number;
  // Es parte de una hoja compartida: si no tiene tinta, no hay nada que enseñar.
  parcial: boolean;
}

type Pagina = Pick<PaginaEscrita, "paginaId" | "marca" | "enlaces">;

const IGUAL = 0.005; // dos medidas que se diferencian en menos están a la misma altura

const enOrden = (enlaces: readonly EnlaceEscrito[] = []) =>
  [...enlaces].sort((a, b) => a.arriba - b.arriba || a.izquierda - b.izquierda);

const franja = ({ paginaId, marca }: Pagina, desde: number, hasta: number): TramoEscrito[] =>
  hasta - desde > IGUAL ? [{ paginaId, marca, desde, hasta, parcial: true }] : [];

/** Desde lo alto de `paginas` hasta la primera etiqueta que aparezca, sea de quien sea. */
export function hastaLaEtiqueta(paginas: readonly Pagina[]): TramoEscrito[] {
  const tramos: TramoEscrito[] = [];
  for (const p of paginas) {
    const primera = enOrden(p.enlaces)[0];
    tramos.push(...franja(p, 0, primera ? primera.arriba : 1));
    if (primera) break;
  }
  return tramos;
}

/**
 * Lo escrito debajo de una etiqueta, hasta la siguiente. Si no hay otra en esa página, sigue en las
 * que vienen. `paginas` son las visibles del cuaderno, en orden.
 *
 * Con copias de la misma etiqueta empieza en la primera, y las demás también son límites. Dos
 * etiquetas una al lado de otra comparten lo de abajo: no hay cómo saber de cuál es.
 */
export function tramosDeEnlace(paginas: readonly Pagina[], enlaceId: string): TramoEscrito[] {
  const i = paginas.findIndex(p => p.enlaces?.some(l => l.enlaceId === enlaceId));
  if (i < 0) return [];
  const enlaces = enOrden(paginas[i].enlaces);
  const suya = enlaces.find(l => l.enlaceId === enlaceId)!;
  const siguiente = enlaces.find(l => l.arriba > suya.arriba + suya.alto / 2);
  const desde = Math.min(1, suya.arriba + suya.alto);
  if (siguiente) return franja(paginas[i], desde, siguiente.arriba);
  return [...franja(paginas[i], desde, 1), ...hastaLaEtiqueta(paginas.slice(i + 1))];
}

/** Una hoja entera, de una sola nota. */
export const hojaEntera = ({ paginaId, marca }: Pagina): TramoEscrito => ({ paginaId, marca, desde: 0, hasta: 1, parcial: false });

// Qué parte de un cuaderno a mano es de cada nota (docs/espina-y-cuadernos.md §2). No se adivina
// mirando la tinta: se sabe dónde está la etiqueta de cada enlace, y ella es el límite. Una raya
// trazada a mano no cambia nada; mover la etiqueta, sí. Un enlace en forma de cuadrito no es límite de
// nadie: va puesto sobre lo que ya hay en la hoja (§5.1).
import { buscarEnlace, enOrden, esCuadro, type EnlaceEscrito, type PaginaEscrita } from "./escritas";
import type { Zona } from "./recorte";

/** Una franja de una página, de borde a borde. Las medidas van de 0 a 1 del alto de su imagen. */
export interface TramoEscrito {
  paginaId: string;
  marca: string;
  desde: number;
  hasta: number;
  // Es parte de una hoja compartida: si no tiene tinta, no hay nada que enseñar.
  parcial: boolean;
  // El cuadrito de la nota, de 0 a 1 de la imagen: se enseña la hoja alrededor de él, y no la franja entera.
  cuadro?: Zona;
}

type Pagina = Pick<PaginaEscrita, "paginaId" | "marca" | "estado" | "enlaces">;

const IGUAL = 0.005; // dos medidas que se diferencian en menos están a la misma altura

/** Los límites de una página: sus etiquetas con cita. */
const citas = (p: Pagina) => enOrden(p.enlaces).filter(l => !esCuadro(l));

const franja = ({ paginaId, marca }: Pagina, desde: number, hasta: number): TramoEscrito[] =>
  hasta - desde > IGUAL ? [{ paginaId, marca, desde, hasta, parcial: true }] : [];

/** Desde lo alto de `paginas` hasta la primera etiqueta que aparezca, sea de quien sea. */
export function hastaLaEtiqueta(paginas: readonly Pagina[]): TramoEscrito[] {
  const tramos: TramoEscrito[] = [];
  for (const p of paginas) {
    const [primera] = citas(p);
    tramos.push(...franja(p, 0, primera ? primera.arriba : 1));
    if (primera) break;
  }
  return tramos;
}

/**
 * La hoja alrededor de un cuadrito, sin pasar de la cita de arriba ni de la de abajo. Una cita que está a
 * su misma altura no cuenta: el cuadrito está encima o al lado, y cortar por ella lo partiría.
 */
function alrededorDe(p: Pagina, c: EnlaceEscrito): TramoEscrito {
  const limites = citas(p);
  const desde = Math.max(0, ...limites.map(l => l.arriba + l.alto).filter(y => y <= c.arriba));
  const hasta = Math.min(1, ...limites.map(l => l.arriba).filter(y => y >= c.arriba + c.alto));
  return { paginaId: p.paginaId, marca: p.marca, desde, hasta, parcial: true, cuadro: { x: c.izquierda, y: c.arriba, ancho: c.ancho, alto: c.alto } };
}

/**
 * Lo escrito debajo de una etiqueta, hasta la siguiente. Si no hay otra en esa página, sigue en las
 * que vienen. `paginas` son las visibles del cuaderno, en orden. De un cuadrito, lo que lo rodea.
 *
 * Con copias de la misma etiqueta empieza en la primera, y las demás citas también son límites. Dos
 * etiquetas una al lado de otra comparten lo de abajo: no hay cómo saber de cuál es.
 */
export function tramosDeEnlace(paginas: readonly Pagina[], enlaceId: string): TramoEscrito[] {
  const encontrado = buscarEnlace(paginas, enlaceId);
  if (!encontrado) return [];
  const { pagina: i, enlace: suya } = encontrado;
  if (esCuadro(suya)) return [alrededorDe(paginas[i], suya)];
  const siguiente = citas(paginas[i]).find(l => l.arriba > suya.arriba + suya.alto / 2);
  const desde = Math.min(1, suya.arriba + suya.alto);
  if (siguiente) return franja(paginas[i], desde, siguiente.arriba);
  return [...franja(paginas[i], desde, 1), ...hastaLaEtiqueta(paginas.slice(i + 1))];
}

/** Una hoja entera, de una sola nota. */
export const hojaEntera = ({ paginaId, marca }: Pagina): TramoEscrito => ({ paginaId, marca, desde: 0, hasta: 1, parcial: false });

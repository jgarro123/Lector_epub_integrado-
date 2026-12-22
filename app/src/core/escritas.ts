// Notas escritas a mano en Las notas, la otra app de Juan. Aquí está lo que MI lector recuerda de
// cada hoja y las reglas para reconocerla, sin pantalla, base de datos ni Android.
// El acuerdo entre las dos apps está en docs/nota-escrita.md (§4).
import type { Nota } from "./notas";

/** Versión del acuerdo. Si una app habla una más nueva, la otra pide actualizarse. */
export const CONTRATO = 1;

export type TipoEscrita = "general" | "capitulo" | "pasaje";
export type EstadoEscrita = "activa" | "papelera";

export interface PaginaEscrita {
  paginaId: string;
  marca: string; // cambia si cambia algo visible. Solo se compara por igualdad
  escrita: boolean; // false: la hoja existe, pero nunca se escribió en ella
  estado: EstadoEscrita;
}

/** Lo que MI lector sabe de una hoja. La tinta original vive en Las notas. */
export interface Escrita {
  cuadernoId: string; // el id del cuaderno en Las notas: no cambia nunca
  tipo: TipoEscrita;
  libroId: string;
  notaId?: string; // en un pasaje
  cfi?: string; // en un capítulo: dónde empieza
  vista: boolean; // ¿Las notas nos la mostró alguna vez? Si después falta, es que se perdió algo
  estado: EstadoEscrita;
  marca?: string; // la del cuaderno, cuando se copiaron todas sus páginas
  paginas: PaginaEscrita[];
}

const VALIDO = /^[a-z0-9-]{1,100}$/;

function idValido(id: string) {
  // Un id que Las notas rechazaría crearía una hoja imposible de volver a encontrar.
  if (!VALIDO.test(id)) throw new Error("Esta nota no se puede enlazar con Las notas.");
  return id;
}

/** La nota de MI lector que representa el cuaderno a mano de un libro: una sola, en todos los dispositivos. */
export const idNotaGeneral = (libroId: string) => "general-" + libroId;

/**
 * A qué hoja le corresponde una nota. Un capítulo se reconoce por el lugar donde empieza y no por
 * su nota: así, borrarla y crearla otra vez lleva a la misma hoja (docs/nota-escrita.md §4.1).
 */
export async function crearEscrita(nota: Nota): Promise<Escrita> {
  const base = { libroId: nota.libroId, vista: false, estado: "activa" as const, paginas: [] };
  if (nota.tipo === "nota_libro") {
    return { ...base, tipo: "general", cuadernoId: idValido("milector-general-" + nota.libroId) };
  }
  if (nota.tipo === "nota_capitulo") {
    const cfi = nota.ancla!.cfi;
    const bytes = new TextEncoder().encode(nota.libroId + "\n" + cfi);
    const resumen = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const clave = Array.from(resumen, b => b.toString(16).padStart(2, "0")).join("");
    return { ...base, tipo: "capitulo", cfi, cuadernoId: "milector-capitulo-" + clave };
  }
  return { ...base, tipo: "pasaje", notaId: nota.id, cuadernoId: idValido("milector-pasaje-" + nota.id) };
}

/**
 * ¿Esta hoja es de esta nota? Se compara sin calcular la huella del capítulo, para poder
 * preguntarlo mientras se dibuja la pantalla.
 */
export function esDeLaNota(e: Escrita, nota: Nota): boolean {
  if (e.libroId !== nota.libroId) return false;
  switch (e.tipo) {
    case "general": return nota.id === idNotaGeneral(nota.libroId);
    case "capitulo": return nota.tipo === "nota_capitulo" && nota.ancla?.cfi === e.cfi;
    case "pasaje": return nota.id === e.notaId;
  }
}

/** Las páginas que se muestran: con algo escrito y fuera de la papelera. */
export function paginasVisibles(e: Escrita): PaginaEscrita[] {
  // Con el cuaderno entero en la papelera se siguen viendo: podrían ser la única copia a mano.
  return e.paginas.filter(p => p.escrita && (p.estado === "activa" || e.estado === "papelera"));
}

export const tieneTinta = (e: Escrita | undefined) => !!e && e.paginas.some(p => p.escrita);

/** Un título para Las notas: una línea, sin caracteres raros y de 1 a 200 letras. */
export function etiqueta(texto: string | undefined, limite: number, siFalta: string): string {
  const limpio = (texto ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
  const letras = Array.from(limpio);
  return (letras.length > limite ? letras.slice(0, limite - 1).join("").trimEnd() + "…" : limpio) || siFalta;
}

/** «03 · Título»: con ceros, porque Las notas ordena por nombre. */
export function nombreDeCapitulo(posicion: number, total: number, titulo: string | undefined): string {
  const cifras = Math.max(2, String(total).length);
  return etiqueta(String(posicion).padStart(cifras, "0") + " · " + (titulo || "Capítulo"), 200, "Capítulo");
}

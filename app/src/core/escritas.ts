// Notas escritas a mano en Las notas, la otra app de Juan. Aquí está lo que MI lector recuerda de
// cada hoja y las reglas para reconocerla, sin pantalla, base de datos ni Android.
// El acuerdo entre las dos apps está en docs/nota-escrita.md (§4).
import { esEntradaEnlazada } from "./cuadernos";
import type { Nota } from "./notas";

/** Versión del acuerdo. Si una app habla una más nueva, la otra pide actualizarse. */
export const CONTRATO = 1;

export type TipoEscrita = "general" | "capitulo" | "pasaje";
export type EstadoEscrita = "activa" | "papelera";

/** Una etiqueta dentro de la hoja que lleva a un pasaje del libro. Las medidas van de 0 a 1 de su imagen. */
export interface EnlaceEscrito {
  enlaceId: string; // el id de la entrada del cuaderno
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number;
}

export interface PaginaEscrita {
  paginaId: string;
  marca: string; // cambia si cambia algo visible. Solo se compara por igualdad
  escrita: boolean; // false: la hoja existe, pero nunca se escribió en ella
  estado: EstadoEscrita;
  enlaces?: EnlaceEscrito[]; // puede haber copias del mismo, y en cualquier hoja: todas se tocan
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
  // Una entrada enlazada no tiene hoja propia: comparte la de su cuaderno.
  const capitulo = nota.tipo === "nota_capitulo" ? nota.ancla!.cfi : nota.capituloCfi;
  if (nota.tipo === "nota_libro" && !capitulo) {
    return { ...base, tipo: "general", cuadernoId: idValido("milector-general-" + nota.libroId) };
  }
  if (capitulo) {
    const bytes = new TextEncoder().encode(nota.libroId + "\n" + capitulo);
    const resumen = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const clave = Array.from(resumen, b => b.toString(16).padStart(2, "0")).join("");
    return { ...base, tipo: "capitulo", cfi: capitulo, cuadernoId: "milector-capitulo-" + clave };
  }
  return { ...base, tipo: "pasaje", notaId: nota.id, cuadernoId: idValido("milector-pasaje-" + nota.id) };
}

/**
 * ¿Esta hoja es de esta nota? Se compara sin calcular la huella del capítulo, para poder
 * preguntarlo mientras se dibuja la pantalla.
 */
export function esDeLaNota(e: Omit<Escrita, "marca">, nota: Nota): boolean {
  if (e.libroId !== nota.libroId) return false;
  switch (e.tipo) {
    case "general": return nota.id === idNotaGeneral(nota.libroId);
    case "capitulo": return nota.tipo === "nota_capitulo" && nota.ancla?.cfi === e.cfi;
    case "pasaje": return nota.id === e.notaId;
  }
}

/** ¿Es la hoja donde se escribe esta nota? Para una entrada enlazada, la de todo su cuaderno. */
export function esSuHoja(e: Omit<Escrita, "marca">, nota: Nota): boolean {
  if (!esEntradaEnlazada(nota)) return esDeLaNota(e, nota);
  return e.libroId === nota.libroId && (nota.capituloCfi ? e.tipo === "capitulo" && e.cfi === nota.capituloCfi : e.tipo === "general");
}

/**
 * De esa hoja, lo que es de la nota. De una entrada enlazada, la página de su enlace. En Las notas se
 * puede copiar la etiqueta: entonces vale la primera que no esté en la papelera, la misma que abre el lápiz.
 */
export function paginasDeLaNota<P extends PaginaEscrita>(e: Omit<Escrita, "marca" | "paginas"> & { paginas: P[] }, nota: Nota): P[] {
  if (!esSuHoja(e, nota)) return [];
  if (!esEntradaEnlazada(nota)) return e.paginas;
  const suyas = e.paginas.filter(p => p.enlaces?.some(l => l.enlaceId === nota.id));
  const pagina = suyas.find(p => p.estado === "activa") ?? suyas[0];
  return pagina ? [pagina] : [];
}

/** Las páginas que se muestran: con algo escrito y fuera de la papelera. */
export function paginasVisibles(e: Pick<Escrita, "estado" | "paginas">): PaginaEscrita[] {
  // Con el cuaderno entero en la papelera se siguen viendo: podrían ser la única copia a mano.
  return e.paginas.filter(p => p.escrita && (p.estado === "activa" || e.estado === "papelera"));
}

// --- El índice que viaja por Drive ---
// Va en un archivo propio, fuera de los de sincronización: las versiones anteriores de la app no lo
// miran y siguen funcionando. Cada dispositivo publica solo lo que le mostró su Las notas.

const VERSION_INDICE = 1;

export interface PaginaPublicada extends PaginaEscrita {
  imagen?: string; // el id de su imagen en Drive. Sin él se sabe que hay tinta, pero aún no se puede ver
}
export type EscritaPublicada = Omit<Escrita, "marca" | "paginas"> & { paginas: PaginaPublicada[] };
export interface IndiceEscritas {
  schemaVersion: number;
  dispositivoId: string;
  escritoEn: string;
  registros: EscritaPublicada[];
}

export const crearIndice = (dispositivoId: string, escritoEn: string, registros: EscritaPublicada[]): IndiceEscritas =>
  ({ schemaVersion: VERSION_INDICE, dispositivoId, escritoEn, registros });

/** El dispositivo que escribió ese índice, o nada si el archivo es otra cosa. */
export const autorDeIndice = (ruta: string) => /^escritas\/([a-zA-Z0-9_-]+)\.json$/.exec(ruta)?.[1];

export class IndiceMasNuevo extends Error {}

/** Una zona que no cabe en su imagen no se podría tocar donde se ve. */
export function enlaceValido(l: EnlaceEscrito): boolean {
  const medida = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
  return VALIDO.test(l?.enlaceId) && medida(l.izquierda) && medida(l.arriba) && medida(l.ancho) && medida(l.alto);
}

/** Si algo no cuadra se rechaza entero: es mejor conservar lo que ya se tenía que mezclarlo con datos rotos. */
export function leerIndice(datos: unknown, autor: string): IndiceEscritas {
  const i = datos as IndiceEscritas | null;
  if (typeof i?.schemaVersion === "number" && i.schemaVersion > VERSION_INDICE) throw new IndiceMasNuevo();
  const estado = (e: unknown) => e === "activa" || e === "papelera";
  const id = (v: unknown) => typeof v === "string" && /^[a-zA-Z0-9_-]+$/.test(v);
  const pagina = (p: PaginaPublicada) => id(p?.paginaId) && typeof p.escrita === "boolean" && estado(p.estado) &&
    (p.marca === "" || id(p.marca)) && (p.imagen === undefined || id(p.imagen)) &&
    (p.enlaces === undefined || (Array.isArray(p.enlaces) && p.enlaces.every(enlaceValido)));
  const registro = (r: EscritaPublicada) => id(r?.cuadernoId) && id(r.libroId) && estado(r.estado) &&
    typeof r.vista === "boolean" && Array.isArray(r.paginas) && r.paginas.every(pagina) &&
    (r.tipo === "general" || (r.tipo === "capitulo" && typeof r.cfi === "string") || (r.tipo === "pasaje" && id(r.notaId)));
  if (i?.schemaVersion !== VERSION_INDICE || i.dispositivoId !== autor || !Number.isFinite(Date.parse(i.escritoEn)) ||
      !Array.isArray(i.registros) || !i.registros.every(registro)) throw new Error("El índice de hojas a mano no es válido.");
  return i;
}

/** Primero lo último que se escribió: si dos dispositivos conocen la misma página, vale el más reciente. */
export const masRecientes = <T extends { indice: IndiceEscritas }>(recibidos: T[]) =>
  [...recibidos].sort((a, b) => Date.parse(b.indice.escritoEn) - Date.parse(a.indice.escritoEn));

export const tieneTinta = (e: Pick<Escrita, "paginas"> | undefined) => !!e && e.paginas.some(p => p.escrita);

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

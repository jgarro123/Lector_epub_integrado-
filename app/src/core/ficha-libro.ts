// Lo que cuenta la ficha de un libro, en palabras. Juan no quiere que la app lo mida
// («registrar no es mostrar»): los totales se calculan en biblioteca.ts, pero aquí la historia se
// dice con frases. Cada frase lleva el nombre de su dato, para poder quitarla o cambiarla sola.
import type { Experiencia } from "./biblioteca";
import type { DatosEpub } from "./modelo";
import { haceCuanto, parteDelLibro } from "./sorpresa";

/** Una página de novela trae unos 1800 caracteres con espacios. Es la medida de una cuartilla de editorial. */
export const CARACTERES_POR_PAGINA = 1800;

export const estimarPaginas = (caracteres: number) => Math.max(1, Math.round(caracteres / CARACTERES_POR_PAGINA));

/** Siempre dice si las páginas son las del libro de papel o un cálculo. */
export function textoPaginas({ cuantas, reales }: NonNullable<DatosEpub["paginas"]>): string {
  if (reales) return cuantas === 1 ? "1 página en papel" : `${cuantas} páginas en papel`;
  // Un cálculo no sabe de unidades: «≈ 317» parecería exacto.
  const redondo = cuantas < 20 ? cuantas : Math.round(cuantas / 10) * 10;
  return redondo === 1 ? "≈ 1 página (estimada)" : `≈ ${redondo} páginas (estimadas)`;
}

export interface Frase {
  dato: "estado" | "lugar" | "inicio" | "ultima" | "equipos" | "marcas";
  texto: string;
}

// A mediodía: «2026-12-14» a secas es medianoche en Londres, que en Colombia todavía es el 13.
const cuando = (dia: string, ahora: Date) => haceCuanto(dia + "T12:00:00", ahora);

const enumerar = (cosas: string[]) =>
  cosas.length < 2 ? cosas.join("") : cosas.slice(0, -1).join(", ") + " y " + cosas[cosas.length - 1];

/** `equipos`: «la tablet», «el PC»… Vacío si solo se ha leído en este dispositivo. */
export function contarHistoria(e: Experiencia, ahora: Date, equipos: readonly string[] = []): Frase[] {
  const frases: Frase[] = [];
  const decir = (dato: Frase["dato"], texto: string) => frases.push({ dato, texto });
  if (e.estado === "sin-empezar") decir("estado", "Todavía no lo has empezado.");
  else if (e.estado !== "terminado") {
    const lugar = [e.capitulo && `en «${e.capitulo}»`, e.porcentaje !== undefined && parteDelLibro(e.porcentaje / 100)];
    const donde = lugar.filter(Boolean).join(", ");
    if (donde) decir("lugar", `${e.estado === "dejado" ? "Lo dejaste" : "Vas"} ${donde}.`);
  }
  // Lo que pasó el mismo día que se empezó no hace falta contarlo dos veces.
  if (e.empezadoEl && e.empezadoEl !== e.terminadoEl) decir("inicio", `Lo empezaste ${cuando(e.empezadoEl, ahora)}.`);
  // En un libro terminado, lo último que importa es el final.
  if (e.terminadoEl) decir("estado", `Lo terminaste ${cuando(e.terminadoEl, ahora)}.`);
  else if (e.ultimoDia && e.ultimoDia !== e.empezadoEl) {
    decir("ultima", `La última vez que lo abriste fue ${cuando(e.ultimoDia, ahora)}.`);
  }
  if (equipos.length) decir("equipos", `${e.estado === "leyendo" ? "Lo lees" : "Lo leíste"} en ${enumerar([...equipos])}.`);
  const marcas = [e.subrayados && "tus subrayados", e.notas && "tus notas", e.marcadores && "tus páginas marcadas"];
  const guarda = marcas.filter((m): m is string => !!m);
  if (guarda.length) decir("marcas", `Guarda ${enumerar(guarda)}.`);
  return frases;
}

const idiomas = new Intl.DisplayNames(["es"], { type: "language", fallback: "none" });

/** «es-CO» → «español de Colombia». Si el código no existe, tal como venga. */
export function nombreIdioma(codigo: string): string {
  try {
    return idiomas.of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
}

/** «1,2 MB», como lo diría el explorador de archivos. */
export function textoTamano(bytes: number): string {
  const mb = bytes / 1_048_576;
  return mb < 0.1 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${mb.toLocaleString("es", { maximumFractionDigits: 1 })} MB`;
}

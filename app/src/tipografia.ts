// La página a tu medida (panel «Aa»): letra, tamaño, interlineado, márgenes, ancho de línea…
// Ver docs/diseno.md, «La página a tu medida».
//
// Las preferencias son POR DISPOSITIVO (la tablet de noche y el PC de día piden cosas distintas)
// y valen para todos los libros. Se guardan solo en este dispositivo, como el tema.
import { buscarFuente, FUENTE_PREDETERMINADA, pilaCss } from "./catalogo-fuentes";
import type { Modo } from "./tema";

export type Margen = "estrecho" | "medio" | "amplio";
export type Grosor = "fino" | "normal" | "firme";
export type Alineacion = "justificado" | "bandera";
export type Parrafos = "sangria" | "espacio";
export type TipoDispositivo = "tablet" | "pc";

export interface Pagina {
  fuente: string; // id del catálogo (catalogo-fuentes.ts)
  tam: number; // tamaño de letra en px
  interlineado: number;
  margen: Margen;
  ancho: number; // máximo de letras por línea, más o menos
  columnas: 1 | 2;
  alineacion: Alineacion;
  guiones: boolean;
  grosor: Grosor;
  parrafos: Parrafos;
}

// Las opciones que ofrece el panel. El tamaño va de 1 en 1 entre los límites.
export const TAMANO = { minimo: 14, maximo: 32 };
export const INTERLINEADOS = [1.3, 1.45, 1.55, 1.6, 1.75, 1.9];
export const ANCHOS = [45, 55, 65, 70, 75];
export const MARGENES: Record<Margen, { arriba: number; lados: number }> = {
  estrecho: { arriba: 20, lados: 4 }, // arriba y abajo en px; a los lados, % del ancho (el «gap» de foliate)
  medio: { arriba: 36, lados: 6 },
  amplio: { arriba: 56, lados: 10 },
};
export const GROSORES: Record<Grosor, number> = { fino: 350, normal: 400, firme: 470 };

/** Valores de partida, decididos con el usuario (2026-12-14). */
export function predeterminada(tipo: TipoDispositivo): Pagina {
  const comun = {
    fuente: FUENTE_PREDETERMINADA,
    columnas: 1 as const,
    alineacion: "justificado" as const,
    guiones: true,
    grosor: "normal" as const,
    parrafos: "sangria" as const,
  };
  return tipo === "tablet"
    ? { ...comun, tam: 20, interlineado: 1.6, margen: "medio", ancho: 65 }
    : { ...comun, tam: 19, interlineado: 1.55, margen: "amplio", ancho: 70 };
}

/** ¿Tablet o PC? Lo decide el puntero: el dedo es «grueso» (coarse), el ratón es fino. */
export function tipoDeDispositivo(punteroGrueso: boolean): TipoDispositivo {
  return punteroGrueso ? "tablet" : "pc";
}

const entre = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
const de = <T extends string>(valor: unknown, opciones: readonly T[], siNo: T): T =>
  opciones.includes(valor as T) ? (valor as T) : siNo;

/**
 * Deja unas preferencias dentro de los límites: lo que falte o venga dañado
 * toma el valor de `base`. Así, una versión vieja o un dato raro nunca rompen la página.
 */
export function normalizar(datos: Partial<Record<keyof Pagina, unknown>>, base: Pagina): Pagina {
  const num = (v: unknown, siNo: number) => (typeof v === "number" && Number.isFinite(v) ? v : siNo);
  return {
    fuente: buscarFuente(typeof datos.fuente === "string" ? datos.fuente : base.fuente).id,
    tam: Math.round(entre(num(datos.tam, base.tam), TAMANO.minimo, TAMANO.maximo)),
    interlineado: entre(num(datos.interlineado, base.interlineado), 1.2, 2.2),
    margen: de(datos.margen, ["estrecho", "medio", "amplio"], base.margen),
    ancho: Math.round(entre(num(datos.ancho, base.ancho), 35, 90)),
    columnas: datos.columnas === 2 ? 2 : datos.columnas === 1 ? 1 : base.columnas,
    alineacion: de(datos.alineacion, ["justificado", "bandera"], base.alineacion),
    guiones: typeof datos.guiones === "boolean" ? datos.guiones : base.guiones,
    grosor: de(datos.grosor, ["fino", "normal", "firme"], base.grosor),
    parrafos: de(datos.parrafos, ["sangria", "espacio"], base.parrafos),
  };
}

const CLAVE = "mi-lector.pagina";

/** Lee las preferencias de este dispositivo (o las de partida, si no hay). */
export function leerPagina(tipo: TipoDispositivo, almacen: Pick<Storage, "getItem"> = localStorage): Pagina {
  const base = predeterminada(tipo);
  try {
    return normalizar(JSON.parse(almacen.getItem(CLAVE) ?? "{}") ?? {}, base);
  } catch {
    return base;
  }
}

/** La letra con que se lee ahora en este dispositivo: siempre una del catálogo. La de partida es la misma en todos. */
export const letraEnUso = (almacen?: Pick<Storage, "getItem">) => leerPagina("tablet", almacen).fuente;

export function guardarPagina(pagina: Pagina, almacen: Pick<Storage, "setItem"> = localStorage): void {
  almacen.setItem(CLAVE, JSON.stringify(pagina));
}

/** El grosor real: de noche, un poco más fino (irradiación); y nunca por debajo de lo que trae la letra. */
export function grosorEfectivo(pagina: Pagina, modo: Modo): number {
  const fuente = buscarFuente(pagina.fuente);
  const deseado = GROSORES[pagina.grosor] - (modo === "oscuro" ? 30 : 0);
  if (!fuente.variable) return 400; // las letras estáticas solo traen normal (400) y negrita (700)
  return Math.max(fuente.pesoMinimo, deseado);
}

/** CSS de la página para el interior del libro (se suma al de los colores, en tema-libro.ts). */
export function cssPagina(pagina: Pagina, modo: Modo): string {
  const fuente = buscarFuente(pagina.fuente);
  const guiones = pagina.guiones ? "auto" : "manual";
  const parrafos =
    pagina.parrafos === "sangria"
      ? "p { margin-top: 0 !important; margin-bottom: 0 !important; } p + p { text-indent: 1.5em !important; }"
      : `p { margin-top: 0 !important; margin-bottom: ${(pagina.interlineado * 0.6).toFixed(2)}em !important; text-indent: 0 !important; }`;
  return `
html { font-size: ${pagina.tam}px !important; font-family: ${pilaCss(fuente)}; }
body { font-size: 1rem !important; font-weight: ${grosorEfectivo(pagina, modo)}; }
p, li, blockquote, dd {
  line-height: ${pagina.interlineado} !important;
  hyphens: ${guiones} !important; -webkit-hyphens: ${guiones} !important;
}
p { text-align: ${pagina.alineacion === "justificado" ? "justify" : "left"} !important; }
${parrafos}
h1, h2, h3, h4, h5, h6 { line-height: 1.2 !important; text-indent: 0 !important; }
`;
}

/**
 * Atributos del paginador de foliate: márgenes, separación entre columnas, ancho máximo
 * de cada columna y cuántas columnas como mucho.
 * El ancho se calcula en px a partir de las letras por línea: una letra media mide
 * más o menos medio cuerpo (0,5 × tamaño).
 * En pantallas bajas (compacta), el margen de arriba y abajo se reduce: ahí cada renglón cuenta.
 */
export function atributosPaginador(pagina: Pagina, compacta = false): Record<string, string> {
  const m = MARGENES[pagina.margen];
  return {
    margin: `${compacta ? Math.min(m.arriba, 14) : m.arriba}px`,
    gap: `${m.lados}%`,
    "max-inline-size": `${Math.round(pagina.ancho * pagina.tam * 0.5)}px`,
    "max-column-count": String(pagina.columnas),
  };
}

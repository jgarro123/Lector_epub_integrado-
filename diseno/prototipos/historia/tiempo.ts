// La historia lectora, sin pantalla: qué se leyó, cuándo, y cuánto sitio ocupa cada día en la espina.
// Solo usa lo que MI lector ya guarda (días de lectura, notas y fecha de terminado). Es la parte que
// podría pasar a app/src/core/historia.ts, con sus pruebas.
import type { DiaDeLectura } from "../../../app/src/core/modelo";
import type { Nota } from "../../../app/src/core/notas";
import { MESES } from "../../../app/src/core/sorpresa";

// Un momento es un número de días desde 1970 en hora local. La parte decimal es la hora: 0,5 es mediodía.
export type Momento = number;
const DIA_MS = 86_400_000;

export const deDia = (dia: string): Momento => Date.parse(dia + "T00:00:00Z") / DIA_MS;
export const deInstante = (iso: string): Momento => {
  const f = new Date(iso);
  return (f.getTime() - f.getTimezoneOffset() * 60_000) / DIA_MS;
};
const fecha = (t: Momento) => {
  const f = new Date(Math.floor(t) * DIA_MS);
  return { ano: f.getUTCFullYear(), mes: f.getUTCMonth(), dia: f.getUTCDate(), semana: f.getUTCDay() };
};
const inicioDeMes = (ano: number, mes: number): Momento => Date.UTC(ano, mes, 1) / DIA_MS;

export interface LibroLeido {
  id: string; titulo: string; autor: string; color: string;
  portada?: string;
  quitado?: boolean; // ya no está en la biblioteca, pero sus días y sus notas sí
  terminadoEn?: string;
}

/** Algo leído antes de MI lector. `cuando` falta si no se recuerda la fecha. */
export interface Anterior { libro: LibroLeido; cuando?: { desde: string; hasta: string; aproximada?: boolean }; recuerdo?: string }

/** Una temporada con un libro. Dejarlo meses y volver, o releerlo, empieza otra. */
export interface Tramo {
  id: string; libro: LibroLeido;
  desde: Momento; hasta: Momento; // `hasta` es el final del último día
  dias: [Momento, Momento][]; // los días en que consta que se leyó, juntos si son seguidos
  origen: "primera" | "retomado" | "releido" | "anterior";
  final: "terminado" | "leyendo" | "abierto";
  aproximado: boolean;
  recuerdo?: string;
  pista: number; // a qué altura corre, contando desde la espina
}

export interface Punto { nota: Nota; t: Momento; libro: LibroLeido; aMano: boolean; tramo?: Tramo }

export interface Historia {
  tramos: Tramo[]; puntos: Punto[]; sinFecha: Anterior[];
  desde: Momento; hoy: Momento; escala: Escala;
  registro: Momento; // desde cuándo se conocen los días. De lo anterior solo se nombran los años
}

const OTRA_TEMPORADA = 45; // días sin abrirlo. Menos es una pausa; más, dejarlo y volver
const SIGUE_ABIERTO = 90; // como «dejado» en la ficha del libro: tres meses

export function construirHistoria({ libros, lecturas, notas, anteriores = [], ahora, conTinta }: {
  libros: readonly LibroLeido[]; lecturas: readonly DiaDeLectura[]; notas: readonly Nota[];
  anteriores?: readonly Anterior[]; ahora: Date; conTinta: (n: Nota) => boolean;
}): Historia {
  const hoy = deInstante(ahora.toISOString());
  const porId = new Map(libros.map(l => [l.id, l]));
  const puntos: Punto[] = notas.filter(n => !n.borrado && n.autor === "yo" && n.tipo !== "consulta" && porId.has(n.libroId))
    .map(n => ({ nota: n, t: Math.min(hoy, deInstante(n.creadoEn)), libro: porId.get(n.libroId)!, aMano: conTinta(n) }))
    .sort((a, b) => a.t - b.t);

  // Un día vale si se leyó o si se escribió: hay notas de días que la v0.1 no registró.
  const dias = new Map<string, Set<number>>();
  const anotar = (id: string, dia: number) => { (dias.get(id) ?? dias.set(id, new Set()).get(id)!).add(dia); };
  for (const l of lecturas) if (porId.has(l.libroId)) anotar(l.libroId, deDia(l.dia));
  for (const p of puntos) anotar(p.libro.id, Math.floor(p.t));

  const tramos: Tramo[] = [];
  for (const [id, suyos] of dias) {
    const libro = porId.get(id)!;
    const fin = libro.terminadoEn ? deDia(libro.terminadoEn) : undefined;
    let actual: Tramo | undefined;
    for (const d of [...suyos].sort((a, b) => a - b)) {
      const releido = fin !== undefined && d > fin && (!actual || actual.hasta <= fin + 1);
      if (!actual || releido || d - actual.hasta > OTRA_TEMPORADA) {
        const origen = !actual ? "primera" : releido ? "releido" : "retomado";
        actual = { id: `${id}:${d}`, libro, desde: d, hasta: d + 1, dias: [[d, d + 1]], origen, final: "abierto", aproximado: false, pista: 0 };
        tramos.push(actual);
        continue;
      }
      const ultimo = actual.dias.at(-1)!;
      if (d === ultimo[1]) ultimo[1] = d + 1; else actual.dias.push([d, d + 1]);
      actual.hasta = d + 1;
    }
    const suyosT = tramos.filter(t => t.libro === libro);
    const cerrado = fin === undefined ? undefined : suyosT.find(t => t.desde <= fin && fin < t.hasta + 1);
    if (cerrado) cerrado.final = "terminado";
    const ultimo = suyosT.at(-1)!;
    if (ultimo.final === "abierto" && hoy - ultimo.hasta < SIGUE_ABIERTO) ultimo.final = "leyendo";
  }
  for (const a of anteriores) if (a.cuando) tramos.push({
    id: "antes:" + a.libro.id, libro: a.libro, desde: deDia(a.cuando.desde), hasta: deDia(a.cuando.hasta) + 1, dias: [],
    origen: "anterior", final: "abierto", aproximado: !!a.cuando.aproximada, recuerdo: a.recuerdo, pista: 0,
  });
  tramos.sort((a, b) => a.desde - b.desde || a.id.localeCompare(b.id));

  // Los que coinciden en el tiempo corren en paralelo. Cada uno toma la pista libre más cercana a la espina.
  const finPista: Momento[] = [];
  for (const t of tramos) {
    let k = finPista.findIndex(f => f + 1 <= t.desde);
    if (k < 0) k = finPista.length;
    finPista[k] = t.hasta;
    t.pista = k;
  }
  const deLibro = new Map<string, Tramo[]>();
  for (const t of tramos) (deLibro.get(t.libro.id) ?? deLibro.set(t.libro.id, []).get(t.libro.id)!).push(t);
  for (const p of puntos) p.tramo = deLibro.get(p.libro.id)?.find(t => p.t >= t.desde && p.t <= t.hasta);

  const desde = Math.min(Math.floor(hoy), ...tramos.map(t => t.desde));
  return { tramos, puntos, sinFecha: anteriores.filter(a => !a.cuando), desde, hoy, escala: plegar(tramos, desde, hoy),
    registro: Math.min(Math.floor(hoy), ...tramos.filter(t => t.dias.length).map(t => t.desde)) };
}

// ——— Cuánto sitio ocupa el tiempo ———

export interface Pliegue { desde: Momento; hasta: Momento }
export interface Escala {
  total: number;
  u(t: Momento): number; // del tiempo al sitio en la espina, en «días con historia»
  t(u: number): Momento;
  pliegues: Pliegue[]; // meses sin nada, doblados
}

const SEGUIDO = 14; // hasta aquí, un hueco se ve de su tamaño
const SE_NOTA = 45; // desde aquí, además, se marca el pliegue

/**
 * Los días con historia se ven todos del mismo tamaño. Un hueco largo se pliega: sigue en su sitio,
 * y cuanto más largo más ocupa, pero cada vez menos. Diez años en blanco no aplastan dos semanas de lectura.
 */
export function plegar(tramos: readonly Tramo[], desde: Momento, hoy: Momento): Escala {
  const vivos = tramos.flatMap(t => t.dias.length ? t.dias
    // De lo anterior solo se saben las puntas: lo de en medio se pliega como cualquier hueco.
    : [[t.desde, t.desde + 1], [t.hasta - 1, t.hasta]] as [Momento, Momento][])
    .concat([[Math.floor(hoy), hoy]]).sort((a, b) => a[0] - b[0]);
  const juntos: [Momento, Momento][] = [];
  for (const [a, b] of vivos) {
    const u = juntos.at(-1);
    if (u && a - u[1] <= SEGUIDO) u[1] = Math.max(u[1], b); else juntos.push([a, b]);
  }
  const conHistoria = juntos.reduce((s, [a, b]) => s + b - a, 0);
  // Con poca historia, los pliegues también son pequeños.
  const base = Math.max(1.5, Math.min(SEGUIDO, conHistoria * 0.05));
  const T = [desde], U = [0];
  const pliegues: Pliegue[] = [];
  const hasta = (t: Momento, sitio: number) => {
    if (t <= T.at(-1)!) return;
    T.push(t); U.push(U.at(-1)! + sitio);
  };
  for (const [a, b] of juntos) {
    const hueco = a - T.at(-1)!;
    if (hueco > SEGUIDO) {
      if (hueco >= SE_NOTA && !tramos.some(t => t.desde < T.at(-1)! + 1 && t.hasta > a - 1)) pliegues.push({ desde: T.at(-1)!, hasta: a });
      hasta(a, base * (1 + 0.5 * Math.log2(hueco / SEGUIDO)));
    } else hasta(a, hueco);
    hasta(b, b - Math.max(a, T.at(-1)!));
  }
  const entre = (X: number[], Y: number[], x: number) => {
    if (X.length < 2) return Y[0] + x - X[0];
    let a = 0, b = X.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (X[m] <= x) a = m; else b = m; }
    return Y[a] + (x - X[a]) * (Y[b] - Y[a]) / (X[b] - X[a]);
  };
  return { total: Math.max(U.at(-1)!, 0.5), u: t => entre(T, U, t), t: u => entre(U, T, u), pliegues };
}

// ——— Las vértebras: años, meses y días ———

export type Nivel = "ano" | "mes" | "dia";
export interface Periodo { nivel: Nivel; desde: Momento; hasta: Momento }

export function periodoDe(nivel: Nivel, t: Momento): Periodo {
  const f = fecha(t);
  if (nivel === "dia") return { nivel, desde: Math.floor(t), hasta: Math.floor(t) + 1 };
  if (nivel === "mes") return { nivel, desde: inicioDeMes(f.ano, f.mes), hasta: inicioDeMes(f.ano, f.mes + 1) };
  return { nivel, desde: inicioDeMes(f.ano, 0), hasta: inicioDeMes(f.ano + 1, 0) };
}

export function periodosEntre(nivel: Nivel, a: Momento, b: Momento): Periodo[] {
  const lista: Periodo[] = [];
  for (let p = periodoDe(nivel, a); p.desde < b; p = periodoDe(nivel, p.hasta)) lista.push(p);
  return lista;
}

/** ¿Se leyó o se escribió algo en ese rato? */
export const pasoAlgo = (h: Historia, { desde, hasta }: Periodo) => h.tramos.some(t => t.desde < hasta && t.hasta > desde &&
  (!t.dias.length || t.dias.some(([a, b]) => a < hasta && b > desde)));

/** El periodo vecino en el que pasó algo. Los vacíos no se paran: solo se ven al arrastrar. */
export function vecino(h: Historia, { nivel, desde, hasta }: Periodo, paso: number): Periodo | undefined {
  let mejor: Momento | undefined;
  const mirar = (a: Momento, b: Momento) => {
    const t = paso > 0 ? (b > hasta ? Math.max(a, hasta) : undefined) : (a < desde ? Math.min(b, desde) - 0.001 : undefined);
    if (t !== undefined && (mejor === undefined || (t - mejor) * paso < 0)) mejor = t;
  };
  for (const t of h.tramos) if (t.dias.length) t.dias.forEach(([a, b]) => mirar(a, b)); else mirar(t.desde, t.hasta);
  return mejor === undefined ? undefined : periodoDe(nivel, mejor);
}

const mayuscula = (s: string) => s[0].toUpperCase() + s.slice(1);
const SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export const rotuloDeAno = (t: Momento) => String(fecha(t).ano);
export const rotuloDeMes = (t: Momento, corto = false) => corto ? MESES[fecha(t).mes].slice(0, 3) : MESES[fecha(t).mes];
export const rotuloDeDia = (t: Momento, conSemana: boolean) => conSemana ? SEMANA[fecha(t).semana].slice(0, 3) + " " + fecha(t).dia : String(fecha(t).dia);
export const esPrimeroDeMes = (t: Momento) => fecha(t).dia === 1;
export const esEnero = (t: Momento) => fecha(t).mes === 0;
export const diaEntero = (t: Momento) => { const f = fecha(t); return `${f.dia} de ${MESES[f.mes]} de ${f.ano}`; };
export const diaCorto = (t: Momento) => { const f = fecha(t); return `${f.dia} ${MESES[f.mes].slice(0, 3)}`; };

/** Cómo se llama lo que se está viendo: «Marzo de 2025», «Marzo – mayo de 2025», «2023 – 2025». */
export function nombrar(a: Momento, b: Momento): string {
  const x = fecha(a), y = fecha(b);
  if (Math.floor(a) === Math.floor(b)) return mayuscula(SEMANA[x.semana]) + ", " + diaEntero(a);
  if (x.ano !== y.ano) return `${x.ano} – ${y.ano}`;
  if (x.mes !== y.mes) return x.mes === 0 && y.mes === 11 ? String(x.ano) : `${mayuscula(MESES[x.mes])} – ${MESES[y.mes]} de ${x.ano}`;
  return y.dia - x.dia < 12 ? `${x.dia} – ${y.dia} de ${MESES[x.mes]} de ${x.ano}` : mayuscula(MESES[x.mes]) + " de " + x.ano;
}

/** Cuándo, para algo que se recuerda a medias: «hacia 2012», «entre 2015 y 2016». */
export function cuandoAproximado({ desde, hasta }: Tramo): string {
  const x = fecha(desde), y = fecha(hasta - 1);
  if (x.ano !== y.ano) return `entre ${x.ano} y ${y.ano}`;
  return x.mes === y.mes ? `hacia ${MESES[x.mes]} de ${x.ano}` : `hacia ${x.ano}`;
}

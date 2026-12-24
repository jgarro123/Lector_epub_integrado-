// La historia lectora: todos los libros en una sola espina, con el tiempo en lugar de las páginas
// (docs/historia-lectora.md). Aquí está lo que se sabe y cuánto sitio ocupa cada día. Sin pantalla.
// No cuenta nada: registrar no es mostrar.
import type { DiaDeLectura, Libro } from "./modelo";
import type { Nota } from "./notas";
import { MESES } from "./sorpresa";

/** Un momento es un número de días desde 1970 en hora local. La parte decimal es la hora: 0,5 es mediodía. */
export type Momento = number;
const DIA_MS = 86_400_000;

/** De «2026-12-24», que ya es un día local. */
export const deDia = (dia: string): Momento => Date.parse(dia + "T00:00:00Z") / DIA_MS;

/** De una fecha ISO, a la hora de este dispositivo: una nota de las 11 de la noche es de ese día y no del siguiente. */
export const deInstante = (iso: string): Momento => {
  const f = new Date(iso);
  return (f.getTime() - f.getTimezoneOffset() * 60_000) / DIA_MS;
};

const ultimoDe = <T>(lista: readonly T[]): T => lista[lista.length - 1];

const fecha = (t: Momento) => {
  const f = new Date(Math.floor(t) * DIA_MS);
  return { ano: f.getUTCFullYear(), mes: f.getUTCMonth(), dia: f.getUTCDate(), semana: f.getUTCDay() };
};
const inicioDeMes = (ano: number, mes: number): Momento => Date.UTC(ano, mes, 1) / DIA_MS;

/** Lo que se necesita de un libro. Sin título: se leyó, pero en este dispositivo ya no consta cuál era. */
export type LibroLeido = Pick<Libro, "libroId" | "titulo" | "autor" | "color" | "portada" | "terminadoEn"> & {
  quitado: boolean; // no está en la biblioteca, pero sus días y sus notas sí
};

/** Una temporada con un libro. Dejarlo mucho tiempo y volver, o releerlo, empieza otra. */
export interface Temporada {
  id: string;
  libro: LibroLeido;
  desde: Momento;
  hasta: Momento; // el final del último día
  dias: [Momento, Momento][]; // los días en que consta que se leyó, juntos si son seguidos
  origen: "primera" | "retomado" | "releido";
  final: "terminado" | "leyendo" | "abierta";
  terminadoEl?: Momento; // el día que se marcó, si cae en esta temporada
  pista: number; // a qué altura corre, contando desde la espina
}

/** El lugar de una nota en el tiempo. */
export interface Punto { nota: Nota; t: Momento; temporada: Temporada }

export interface Historia {
  temporadas: Temporada[];
  puntos: Punto[];
  desde: Momento;
  hoy: Momento; // el final del día de hoy: la espina no se mueve a medida que pasan las horas
  escala: Escala;
}

const OTRA_TEMPORADA = 45; // días sin abrirlo. Menos es una pausa; más, dejarlo y volver
const SIGUE_ABIERTO = 90; // unos tres meses, como en la ficha del libro
const COMIENZO = 0.1; // releer es volver al principio: abrirlo por el final para consultar algo no lo es

export function construirHistoria({ libros, lecturas, notas, ahora }: {
  libros: readonly LibroLeido[];
  lecturas: readonly DiaDeLectura[];
  notas: readonly Nota[]; // las que tienen algo que mostrar (fichero.ts, seMuestra)
  ahora: Date;
}): Historia {
  const hoy = Math.floor(deInstante(ahora.toISOString())) + 1;
  const porId = new Map(libros.map(l => [l.libroId, l]));
  // Un día o una nota de un libro del que no queda ni la ficha también cuentan. No se le inventa un nombre.
  const libroDe = (libroId: string): LibroLeido => {
    let libro = porId.get(libroId);
    if (!libro) porId.set(libroId, libro = { libroId, titulo: "", autor: "", quitado: true });
    return libro;
  };

  // Un día vale si se leyó o si se escribió. Dos equipos el mismo día son un solo día.
  // El valor dice si ese día se estuvo en el comienzo del libro.
  const diasDe = new Map<string, Map<number, boolean>>();
  const anotar = (libroId: string, dia: number, comienzo: boolean) => {
    if (!Number.isFinite(dia)) return;
    const suyos = diasDe.get(libroId) ?? new Map<number, boolean>();
    diasDe.set(libroId, suyos);
    // El reloj de otro equipo puede ir adelantado: lo de mañana cuenta como de hoy.
    const d = Math.min(dia, hoy - 1);
    suyos.set(d, comienzo || !!suyos.get(d));
  };
  for (const l of lecturas) anotar(l.libroId, deDia(l.dia), !l.tramoDesconocido && l.desdeFraccion <= COMIENZO);
  for (const n of notas) anotar(n.libroId, Math.floor(deInstante(n.creadoEn)), false);

  const temporadas: Temporada[] = [];
  const deLibro = new Map<string, Temporada[]>();
  for (const [libroId, dias] of diasDe) {
    const suyas = temporadasDe(libroDe(libroId), [...dias].sort((a, b) => a[0] - b[0]), hoy);
    deLibro.set(libroId, suyas);
    temporadas.push(...suyas);
  }
  temporadas.sort((a, b) => a.desde - b.desde || a.id.localeCompare(b.id));
  repartirEnPistas(temporadas);

  const puntos = notas.flatMap(nota => {
    const t = Math.min(hoy - 0.001, deInstante(nota.creadoEn));
    const temporada = deLibro.get(nota.libroId)?.find(x => t >= x.desde && t < x.hasta);
    return temporada ? [{ nota, t, temporada }] : [];
  }).sort((a, b) => a.t - b.t);

  const desde = Math.min(hoy - 1, ...temporadas.map(t => t.desde));
  return { temporadas, puntos, desde, hoy, escala: plegar(temporadas, desde, hoy) };
}

function temporadasDe(libro: LibroLeido, dias: [Momento, boolean][], hoy: Momento): Temporada[] {
  const fin = libro.terminadoEn ? deDia(libro.terminadoEn) : undefined;
  const suyas: Temporada[] = [];
  for (const [d, comienzo] of dias) {
    const actual = suyas.length ? ultimoDe(suyas) : undefined;
    // Tras terminarlo, volver al comienzo es leerlo otra vez, aunque sea al día siguiente.
    const releido = fin !== undefined && comienzo && d > fin && !!actual && actual.desde <= fin;
    if (!actual || releido || d - actual.hasta > OTRA_TEMPORADA) {
      suyas.push({
        id: `${libro.libroId}:${d}`, libro, desde: d, hasta: d + 1, dias: [[d, d + 1]],
        origen: !actual ? "primera" : releido ? "releido" : "retomado", final: "abierta", pista: 0,
      });
      continue;
    }
    const ultimo = ultimoDe(actual.dias);
    if (d === ultimo[1]) ultimo[1] = d + 1; else actual.dias.push([d, d + 1]);
    actual.hasta = d + 1;
  }
  const cerrada = fin === undefined ? undefined : suyas.find(t => t.desde <= fin && fin < t.hasta);
  if (cerrada) {
    cerrada.final = "terminado";
    cerrada.terminadoEl = fin;
  }
  const ultima = ultimoDe(suyas);
  // Terminado en un día que no consta (se marcó más tarde): no se dice que se sigue leyendo.
  if ((fin === undefined || ultima.desde > fin) && hoy - ultima.hasta < SIGUE_ABIERTO) ultima.final = "leyendo";
  return suyas;
}

// Las que coinciden en el tiempo corren en paralelo. Cada una toma la pista libre más cercana a la espina.
function repartirEnPistas(temporadas: readonly Temporada[]) {
  const finDePista: Momento[] = [];
  for (const t of temporadas) {
    let k = finDePista.findIndex(f => f + 1 <= t.desde);
    if (k < 0) k = finDePista.length;
    finDePista[k] = t.hasta;
    t.pista = k;
  }
}

// ——— Cuánto sitio ocupa el tiempo ———

export interface Pliegue { desde: Momento; hasta: Momento }

export interface Escala {
  total: number;
  /** Del tiempo al sitio en la espina, contado en días con historia. */
  sitio(t: Momento): number;
  momento(sitio: number): Momento;
  pliegues: Pliegue[]; // meses sin nada, doblados
}

const SE_NOTA = 45; // desde aquí, además de encogerse, el pliegue se marca

/**
 * Los días con historia se ven todos del mismo tamaño. Un hueco largo se pliega: sigue en su lugar, y
 * cuanto más largo más ocupa, pero cada vez menos. Un año en blanco no aplasta dos semanas de lectura.
 */
export function plegar(temporadas: readonly Pick<Temporada, "desde" | "hasta" | "dias">[], desde: Momento, hoy: Momento): Escala {
  const juntos: [Momento, Momento][] = [];
  for (const [a, b] of temporadas.flatMap(t => t.dias).concat([[hoy - 1, hoy]]).sort((a, b) => a[0] - b[0])) {
    const ultimo = juntos.length ? ultimoDe(juntos) : undefined;
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b); else juntos.push([a, b]);
  }
  // Hasta aquí, un hueco se ve de su tamaño. Con poca historia se empieza a encoger antes.
  const conHistoria = juntos.reduce((suma, [a, b]) => suma + b - a, 0);
  const natural = Math.max(5, Math.min(14, conHistoria * 0.2));
  const T = [desde], S = [0];
  const pliegues: Pliegue[] = [];
  const avanzar = (t: Momento, ocupa: number) => {
    if (t <= ultimoDe(T)) return;
    T.push(t);
    S.push(ultimoDe(S) + ocupa);
  };
  for (const [a, b] of juntos) {
    const antes = ultimoDe(T), hueco = a - antes;
    // Dentro de una temporada también hay pausas. Esas no se marcan: el libro seguía abierto.
    if (hueco >= SE_NOTA && !temporadas.some(t => t.desde < antes && t.hasta > a)) pliegues.push({ desde: antes, hasta: a });
    avanzar(a, hueco <= natural ? hueco : natural * (1 + 0.25 * Math.log2(hueco / natural)));
    avanzar(b, b - Math.max(a, antes));
  }
  const entre = (X: number[], Y: number[], x: number) => {
    let a = 0, b = X.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (X[m] <= x) a = m; else b = m;
    }
    return Y[a] + (x - X[a]) * (Y[b] - Y[a]) / (X[b] - X[a]);
  };
  return { total: ultimoDe(S), sitio: t => entre(T, S, t), momento: s => entre(S, T, s), pliegues };
}

// ——— Las vértebras: años, meses y días ———

export type Nivel = "ano" | "mes" | "dia";
export interface Periodo { nivel: Nivel; desde: Momento; hasta: Momento }

export function periodoDe(nivel: Nivel, t: Momento): Periodo {
  const { ano, mes } = fecha(t);
  if (nivel === "dia") return { nivel, desde: Math.floor(t), hasta: Math.floor(t) + 1 };
  if (nivel === "mes") return { nivel, desde: inicioDeMes(ano, mes), hasta: inicioDeMes(ano, mes + 1) };
  return { nivel, desde: inicioDeMes(ano, 0), hasta: inicioDeMes(ano + 1, 0) };
}

export function periodosEntre(nivel: Nivel, a: Momento, b: Momento): Periodo[] {
  const lista: Periodo[] = [];
  for (let p = periodoDe(nivel, a); p.desde < b; p = periodoDe(nivel, p.hasta)) lista.push(p);
  return lista;
}

/** ¿Se leyó o se escribió algo en ese rato? */
export const pasoAlgo = ({ temporadas }: Pick<Historia, "temporadas">, { desde, hasta }: Periodo) =>
  temporadas.some(t => t.desde < hasta && t.hasta > desde && t.dias.some(([a, b]) => a < hasta && b > desde));

/** El periodo más cercano en el que pasó algo. En los vacíos no se para: solo se ven al arrastrar. */
export function vecino({ temporadas }: Pick<Historia, "temporadas">, { nivel, desde, hasta }: Periodo, paso: -1 | 1): Periodo | undefined {
  let mejor: Momento | undefined;
  for (const { dias } of temporadas) for (const [a, b] of dias) {
    const t = paso > 0 ? (b > hasta ? Math.max(a, hasta) : undefined) : (a < desde ? Math.min(b, desde) - 0.001 : undefined);
    if (t !== undefined && (mejor === undefined || (t - mejor) * paso < 0)) mejor = t;
  }
  return mejor === undefined ? undefined : periodoDe(nivel, mejor);
}

// ——— Las palabras ———

const SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const mayuscula = (s: string) => s[0].toUpperCase() + s.slice(1);

export const mismoAno = (a: Momento, b: Momento) => fecha(a).ano === fecha(b).ano;
const mismoMes = (a: Momento, b: Momento) => mismoAno(a, b) && fecha(a).mes === fecha(b).mes;
export const diaEntero = (t: Momento) => { const f = fecha(t); return `${f.dia} de ${MESES[f.mes]} de ${f.ano}`; };
export const diaCorto = (t: Momento) => { const f = fecha(t); return `${f.dia} ${MESES[f.mes].slice(0, 3)}`; };
/** Una vértebra más marcada: enero entre los meses, el día 1 entre los días. */
export const abreOtro = ({ nivel, desde }: Periodo) => nivel === "mes" ? fecha(desde).mes === 0 : nivel === "dia" && fecha(desde).dia === 1;

/** El nombre de una vértebra. Dice también el mes o el año cuando cambia respecto al último escrito. */
export function rotulo({ nivel, desde }: Periodo, previo: Momento | undefined, corto: boolean): string {
  const f = fecha(desde);
  if (nivel === "ano") return String(f.ano);
  const otroAno = previo === undefined ? nivel === "mes" : !mismoAno(previo, desde);
  const ano = otroAno ? " " + f.ano : "";
  if (nivel === "mes") return (corto ? MESES[f.mes].slice(0, 3) : MESES[f.mes]) + ano;
  const mes = previo === undefined || !mismoMes(previo, desde) ? " " + MESES[f.mes].slice(0, 3) : "";
  return (corto ? "" : SEMANA[f.semana].slice(0, 3) + " ") + f.dia + mes + ano;
}

/** Cómo se llama lo que se está viendo: «Marzo de 2025», «Marzo – mayo de 2025», «2023 – 2025». */
export function nombrar(a: Momento, b: Momento): string {
  const x = fecha(a), y = fecha(b);
  if (Math.floor(a) === Math.floor(b)) return mayuscula(SEMANA[x.semana]) + ", " + diaEntero(a);
  if (x.ano !== y.ano) return `${x.ano} – ${y.ano}`;
  if (x.mes !== y.mes) return x.mes === 0 && y.mes === 11 ? String(x.ano) : `${mayuscula(MESES[x.mes])} – ${MESES[y.mes]} de ${x.ano}`;
  return y.dia - x.dia < 12 ? `${x.dia} – ${y.dia} de ${MESES[x.mes]} de ${x.ano}` : `${mayuscula(MESES[x.mes])} de ${x.ano}`;
}

/** Lo que dice de sí misma una temporada que no es la primera. */
export const senal = ({ origen }: Temporada) => origen === "retomado" ? "Retomado" : origen === "releido" ? "Releído" : "";

export const SIN_NOMBRE = "Un libro que ya no está aquí";

/** La temporada en una frase, para quien no ve el dibujo. */
export function relatoDe({ libro, origen, desde, terminadoEl }: Temporada): string {
  const verbo = { primera: "lo empezaste", retomado: "lo retomaste", releido: "volviste a leerlo" }[origen];
  const quien = libro.titulo ? `«${libro.titulo}»${libro.autor ? ", de " + libro.autor : ""}` : SIN_NOMBRE;
  return `${quien}: ${verbo} el ${diaEntero(desde)}` + (terminadoEl !== undefined ? ` y lo terminaste el ${diaEntero(terminadoEl)}` : "") + "." +
    (libro.titulo && libro.quitado ? " Ya no está en tu biblioteca." : "");
}

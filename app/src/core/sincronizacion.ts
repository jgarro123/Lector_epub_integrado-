// Fase 3. Las reglas de combinación se pueden usar en el lector y en el futuro
// servidor de Claude. Aquí no hay red, reloj, IndexedDB ni estado de una sesión.
import type { DiaDeLectura, Libro, Progreso } from "./modelo";
import type { Nota } from "./notas";
import type { Paleta } from "./paleta";

// El EPUB y su miniatura son binarios. El catálogo solo necesita la ficha.
export type FichaLibro = Omit<Libro, "portada"> & {
  actualizadoEn?: string;
  borrado?: boolean;
};

export interface Dispositivo {
  dispositivoId: string;
  nombre: string;
  plataforma: string;
  ultimaVez: string;
}

export interface DatosCompartidos {
  biblioteca: FichaLibro[];
  progreso: Progreso[];
  notas: Nota[];
  lecturas: DiaDeLectura[];
  paletas: Paleta[];
  dispositivos: Dispositivo[];
}

// Un empate de versión puede significar que dos dispositivos editaron sin
// conexión. La vista usa la elegida, pero el consumidor recibe ambas copias.
export interface ConflictoNota {
  elegida: Nota;
  alternativas: Nota[];
}

export interface Resultado extends DatosCompartidos {
  conflictos: ConflictoNota[];
}

export type Aporte = { [K in keyof Resultado]?: readonly Resultado[K][number][] };

function comparar(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Dos JSON con las mismas claves en distinto orden son la misma copia.
// La comparación no puede depender del idioma del PC o de la tablet.
export function jsonEstable(valor: unknown): string {
  return JSON.stringify(valor, (_clave, dato) => {
    if (dato === null || typeof dato !== "object" || Array.isArray(dato)) return dato;
    return Object.fromEntries(Object.keys(dato).sort().map(k => [k, dato[k]]));
  });
}

export function instante(fecha: string): number {
  const ms = Date.parse(fecha);
  // Una hora sin zona se interpretaría de manera distinta en cada dispositivo.
  // Date.parse además normaliza algunos días imposibles, como el 30 de febrero.
  if (!Number.isFinite(ms) || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(fecha) ||
      new Date(fecha.slice(0, 10)).toISOString().slice(0, 10) !== fecha.slice(0, 10)) {
    throw new Error("Fecha de sincronización inválida o sin zona horaria");
  }
  return ms;
}

function recientes<T>(
  filas: readonly T[],
  clave: (fila: T) => string,
  fecha: (fila: T) => string,
  desempatar: (a: T, b: T) => number = () => 0,
): T[] {
  const porClave = new Map<string, T>();
  for (const fila of filas) {
    const id = clave(fila);
    const anterior = porClave.get(id);
    const fechaFila = instante(fecha(fila));
    if (anterior === undefined || (fechaFila - instante(fecha(anterior)) ||
        desempatar(fila, anterior) || comparar(jsonEstable(fila), jsonEstable(anterior))) > 0) {
      porClave.set(id, fila);
    }
  }
  return [...porClave.keys()].sort().map(id => porClave.get(id)!);
}

export function fichaCompartida(libro: FichaLibro & { portada?: Blob; epub?: Blob }): FichaLibro {
  const { portada: _portada, epub: _epub, ...ficha } = libro;
  return ficha;
}

function combinarBiblioteca(libros: FichaLibro[]): FichaLibro[] {
  const fichas = libros.map(fichaCompartida);
  const fecha = (l: FichaLibro) => l.actualizadoEn ?? l.anadidoEn;
  const vigentes = recientes(fichas, l => l.libroId, fecha,
    (a, b) => Number(!!a.borrado) - Number(!!b.borrado) || Number(!!a.driveFileId) - Number(!!b.driveFileId));
  // Una segunda importación del mismo EPUB aún sin subir no invalida su vínculo.
  const conArchivo = recientes(fichas.filter(l => l.driveFileId), l => l.libroId, fecha);
  const archivos = new Map(conArchivo.map(l => [l.libroId, l.driveFileId]));
  // Gana una ficha entera, pero lo que solo sabe otra copia no se pierde. Hace falta porque la
  // 0.9.2 no conoce estos campos: si allí se vuelve a añadir el libro, su ficha es la más reciente
  // y no los trae. Los datos salen del propio EPUB, así que basta un criterio estable; la marca de
  // terminado tiene su propia fecha.
  const datos = new Map<string, FichaLibro["datos"]>();
  for (const { libroId, datos: d } of fichas) {
    if (d && comparar(jsonEstable(d), jsonEstable(datos.get(libroId) ?? "")) > 0) datos.set(libroId, d);
  }
  const marcas = new Map(recientes(
    fichas.flatMap(({ libroId, terminadoEn = null, marcaEn }) => marcaEn && conFecha(marcaEn) ? [{ libroId, terminadoEn, marcaEn }] : []),
    m => m.libroId, m => m.marcaEn).map(m => [m.libroId, m]));
  return vigentes.map(l => {
    const ficha = { ...l, ...marcas.get(l.libroId) };
    if (!ficha.driveFileId && archivos.has(l.libroId)) ficha.driveFileId = archivos.get(l.libroId);
    if (datos.has(l.libroId)) ficha.datos = datos.get(l.libroId);
    return ficha;
  });
}

/** Una marca con la fecha estropeada se ignora: no puede detener toda la sincronización. */
function conFecha(fecha: string) {
  try {
    return Number.isFinite(instante(fecha));
  } catch {
    return false;
  }
}

function combinarNotas(fuentes: Aporte[]) {
  const porId = new Map<string, Nota[]>();
  function incorporar(nota: Nota) {
    if (!Number.isSafeInteger(nota.version) || nota.version < 1) throw new Error("Versión de nota inválida");
    instante(nota.creadoEn);
    instante(nota.actualizadoEn);
    const grupo = porId.get(nota.id);
    const previa = grupo?.[0];
    if (previa && (previa.libroId !== nota.libroId || previa.creadoEn !== nota.creadoEn ||
        previa.dispositivoId !== nota.dispositivoId)) {
      throw new Error("Cambió el libro, la fecha de creación o el dispositivo de origen de una nota");
    }
    if (!grupo || nota.version > grupo[0].version) porId.set(nota.id, [nota]);
    else if (nota.version === grupo[0].version) grupo.push(nota);
  }

  for (const fuente of fuentes) {
    for (const nota of fuente.notas ?? []) incorporar(nota);
    // Conservar los empates si se sincroniza por lotes, hasta que llegue una versión superior.
    for (const conflicto of fuente.conflictos ?? []) {
      incorporar(conflicto.elegida);
      for (const nota of conflicto.alternativas) incorporar(nota);
    }
  }

  const notas: Nota[] = [];
  const conflictos: ConflictoNota[] = [];
  for (const id of [...porId.keys()].sort()) {
    const grupo = porId.get(id)!;
    if (grupo.length === 1) {
      notas.push(grupo[0]);
      continue;
    }
    const distintas = new Map(grupo.map(n => [jsonEstable(n), n]));
    // Ante un empate, no resucitar una nota borrada. A igual hora y versión
    // se necesita un último criterio estable, incluso si el origen es el mismo.
    const [[, elegida], ...resto] = [...distintas].sort(([ka, a], [kb, b]) =>
      Number(b.borrado) - Number(a.borrado) ||
      instante(b.actualizadoEn) - instante(a.actualizadoEn) || comparar(ka, kb));
    notas.push(elegida);
    if (resto.length) conflictos.push({ elegida, alternativas: resto.map(([, nota]) => nota) });
  }
  return { notas, conflictos };
}

/** Combina cualquier número de copias, incluida una biblioteca local vacía al reinstalar.
 * Se incluyen las bajas para que también lleguen a quien estuvo desconectado. */
export function combinarDatos(...fuentes: Aporte[]): Resultado {
  return structuredClone({
    ...combinarNotas(fuentes),
    biblioteca: combinarBiblioteca(fuentes.flatMap(f => f.biblioteca ?? [])),
    // Volver a leer una página anterior cuenta como la posición más reciente.
    progreso: recientes(fuentes.flatMap(f => f.progreso ?? []), p => p.libroId, p => p.leidoEn,
      (a, b) => comparar(a.dispositivoId, b.dispositivoId)),
    // Los minutos ya se acumularon en origen. Repetir una descarga nunca debe sumarlos otra vez.
    lecturas: recientes(fuentes.flatMap(f => f.lecturas ?? []),
      l => JSON.stringify([l.libroId, l.dia, l.dispositivoId]), l => l.actualizadoEn),
    paletas: recientes(fuentes.flatMap(f => f.paletas ?? []), p => p.libroId, p => p.actualizadoEn),
    dispositivos: recientes(fuentes.flatMap(f => f.dispositivos ?? []), d => d.dispositivoId, d => d.ultimaVez),
  });
}

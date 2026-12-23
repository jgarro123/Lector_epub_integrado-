// Lógica pura de la biblioteca: buscar, filtrar y ordenar los libros, saber cómo va cada uno
// y entender los metadatos de un EPUB. Las frases de la ficha están en ficha-libro.ts.
import { diaLocal } from "./lecturas";
import { normalizar } from "./mapa";
import type { DiaDeLectura, Libro, Progreso } from "./modelo";
import type { Nota } from "./notas";

export interface LibroConProgreso {
  libro: Libro;
  progreso?: Progreso;
  empezado: boolean; // tiene avance o algún día de lectura
}

/**
 * Une cada libro con su progreso y los ordena: el último leído primero; los nunca abiertos, por
 * fecha en que se añadieron. `leidos` son los libros con días de lectura: un libro que se quitó y se
 * volvió a añadir puede tener días sin tener avance.
 */
export function ordenarBiblioteca(
  libros: Libro[], progresos: Progreso[], leidos: ReadonlySet<string> = new Set(),
): LibroConProgreso[] {
  const porLibro = new Map(progresos.map((p) => [p.libroId, p]));
  return ordenarLibros(libros.map((libro) => {
    const progreso = porLibro.get(libro.libroId);
    return { libro, progreso, empezado: !!progreso || leidos.has(libro.libroId) };
  }), "lectura");
}

export const ORDENES = ["lectura", "titulo", "autor", "anadido"] as const;
export type Orden = (typeof ORDENES)[number];
export type Filtro = "todos" | "leyendo" | "sin-empezar" | "terminados";

// «sensitivity: base» ordena como un diccionario: sin fijarse en tildes ni mayúsculas.
const alfabeto = new Intl.Collator("es", { sensitivity: "base", numeric: true });

export function ordenarLibros(libros: readonly LibroConProgreso[], orden: Orden): LibroConProgreso[] {
  const titulo = (a: LibroConProgreso, b: LibroConProgreso) => alfabeto.compare(a.libro.titulo, b.libro.titulo);
  const lectura = (x: LibroConProgreso) => x.progreso?.leidoEn ?? x.libro.anadidoEn;
  const comparar: Record<Orden, (a: LibroConProgreso, b: LibroConProgreso) => number> = {
    lectura: (a, b) => lectura(b).localeCompare(lectura(a)),
    titulo,
    // Los libros sin autor van al final: si no, serían los primeros de la lista.
    autor: (a, b) => Number(!a.libro.autor) - Number(!b.libro.autor) ||
      alfabeto.compare(a.libro.autor, b.libro.autor) || titulo(a, b),
    anadido: (a, b) => b.libro.anadidoEn.localeCompare(a.libro.anadidoEn),
  };
  return [...libros].sort(comparar[orden]);
}

/** Cada libro está en uno de los tres filtros, y solo en uno. */
export function filtroDe({ libro, empezado }: LibroConProgreso): Exclude<Filtro, "todos"> {
  if (libro.terminadoEn) return "terminados";
  return empezado ? "leyendo" : "sin-empezar";
}

/** Uno por uno. Si aún no se han leído los datos del EPUB, el autor tal como está en la tarjeta. */
export function autoresDe(libro: Libro): string[] {
  return libro.datos?.autores?.length ? libro.datos.autores : libro.autor ? [libro.autor] : [];
}

/** Busca palabras sueltas en el título y el autor: «garcia soledad» encuentra «Cien años de soledad». */
export function filtrarLibros(
  libros: readonly LibroConProgreso[],
  { texto = "", filtro = "todos", autor = "" }: { texto?: string; filtro?: Filtro; autor?: string },
): LibroConProgreso[] {
  const palabras = normalizar(texto).split(" ").filter(Boolean);
  const buscado = normalizar(autor);
  return libros.filter((x) => {
    if (filtro !== "todos" && filtroDe(x) !== filtro) return false;
    const { libro } = x;
    if (buscado && ![libro.autor, ...autoresDe(libro)].some((a) => normalizar(a) === buscado)) return false;
    const donde = normalizar(libro.titulo + " " + libro.autor);
    return palabras.every((p) => donde.includes(p));
  });
}

// ——— La experiencia de una persona con un libro ———

export type EstadoLectura = "sin-empezar" | "leyendo" | "dejado" | "terminado";

/** Todo lo que se sabe, se muestre o no: qué se enseña lo decide la ficha (registrar no es mostrar). */
export interface Experiencia {
  estado: EstadoLectura;
  porcentaje?: number;
  capitulo?: string;
  empezadoEl?: string; // días locales, AAAA-MM-DD
  ultimoDia?: string;
  terminadoEl?: string;
  dias: number;
  minutos: number;
  dispositivos: string[]; // sus ids, del que se usó más recientemente al que menos
  subrayados: number;
  notas: number; // todo lo que tiene algo escrito, también los subrayados y marcadores comentados
  marcadores: number;
}

const MESES_PARA_DEJADO = 3;

export function resumirExperiencia(
  { libro, progreso, lecturas, notas }: {
    libro: Libro; progreso?: Progreso; lecturas: readonly DiaDeLectura[]; notas: readonly Nota[];
  },
  ahora: Date,
  conTinta: (nota: Nota) => boolean = () => false,
): Experiencia {
  const dias = lecturas.filter((l) => l.libroId === libro.libroId).sort((a, b) => a.dia.localeCompare(b.dia));
  const mias = notas.filter((n) => n.libroId === libro.libroId && !n.borrado && n.autor === "yo" && n.tipo !== "consulta");
  // El avance puede ser más reciente que los días: el de la v0.1 llegó sin ellos.
  const fechas = dias.map((d) => d.dia);
  if (progreso) fechas.push(diaLocal(new Date(progreso.leidoEn)));
  const ultimoDia = fechas.sort().pop();
  const limite = new Date(ahora);
  limite.setMonth(limite.getMonth() - MESES_PARA_DEJADO);
  let estado: EstadoLectura = "sin-empezar";
  if (libro.terminadoEn) estado = "terminado";
  else if (ultimoDia) estado = ultimoDia < diaLocal(limite) ? "dejado" : "leyendo";
  return {
    estado,
    porcentaje: progreso?.porcentaje,
    capitulo: progreso?.capitulo,
    empezadoEl: dias[0]?.dia ?? ultimoDia,
    ultimoDia,
    terminadoEl: libro.terminadoEn ?? undefined,
    dias: new Set(dias.map((d) => d.dia)).size, // un día en dos equipos es un solo día
    minutos: Math.round(dias.reduce((suma, d) => suma + d.minutos, 0)),
    dispositivos: [...new Set([...dias].reverse().map((d) => d.dispositivoId))],
    subrayados: mias.filter((n) => n.tipo === "subrayado").length,
    notas: mias.filter((n) => !!n.contenido.trim() || conTinta(n)).length,
    marcadores: mias.filter((n) => n.tipo === "marcador").length,
  };
}

// Desde aquí se considera que se llegó al final: detrás suele haber créditos y anuncios.
const FRACCION_FINAL = 0.97;

/**
 * Qué día se terminó, cuando la persona lo confirma: el último en que se llegó al final. Si no
 * consta (quizá quedaban solo las notas del editor), el último en que se leyó; si nunca se leyó
 * aquí, hoy.
 */
export function diaDeTermino(lecturas: readonly DiaDeLectura[], ahora: Date): string {
  const ultimo = (dias: readonly DiaDeLectura[]) => dias.map((d) => d.dia).sort().pop();
  return ultimo(lecturas.filter((d) => !d.tramoDesconocido && d.hastaFraccion >= FRACCION_FINAL)) ??
    ultimo(lecturas) ?? diaLocal(ahora);
}

// ——— Los metadatos de un EPUB ———

// En un EPUB, un texto puede venir tal cual o como un "mapa por idioma": { es: "…", en: "…" }.
export type TextoEpub = string | Record<string, string> | undefined | null;

export function textoEpub(valor: TextoEpub): string {
  if (!valor) return "";
  if (typeof valor === "string") return valor.trim();
  return (Object.values(valor)[0] ?? "").trim();
}

// Los autores pueden ser un texto, una persona { name } o una lista de ellas.
export type Persona = string | { name?: TextoEpub } | null | undefined;

/** Los nombres sueltos y sin repetir. Vale también para los temas y las editoriales. */
export function listaDeNombres(personas: Persona | Persona[]): string[] {
  const lista = Array.isArray(personas) ? personas : [personas];
  return [...new Set(lista.map((a) => (typeof a === "string" || !a ? textoEpub(a) : textoEpub(a.name))).filter(Boolean))];
}

export function nombresDeAutores(autores: Persona | Persona[]): string {
  return listaDeNombres(autores).join(", ");
}

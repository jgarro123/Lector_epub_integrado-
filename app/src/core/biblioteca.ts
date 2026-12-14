// Lógica pura de la biblioteca: ordenar los libros y entender los metadatos de un EPUB.
import type { Libro, Progreso } from "./modelo";

export interface LibroConProgreso {
  libro: Libro;
  progreso?: Progreso;
}

/** Une cada libro con su progreso y los ordena: el último leído primero; los nunca abiertos, por fecha en que se añadieron. */
export function ordenarBiblioteca(libros: Libro[], progresos: Progreso[]): LibroConProgreso[] {
  const porLibro = new Map(progresos.map((p) => [p.libroId, p]));
  const fecha = (x: LibroConProgreso) => x.progreso?.leidoEn ?? x.libro.anadidoEn;
  return libros
    .map((libro) => ({ libro, progreso: porLibro.get(libro.libroId) }))
    .sort((a, b) => fecha(b).localeCompare(fecha(a)));
}

// En un EPUB, un texto puede venir tal cual o como un "mapa por idioma": { es: "…", en: "…" }.
export type TextoEpub = string | Record<string, string> | undefined | null;

export function textoEpub(valor: TextoEpub): string {
  if (!valor) return "";
  if (typeof valor === "string") return valor.trim();
  return (Object.values(valor)[0] ?? "").trim();
}

// Los autores pueden ser un texto, una persona { name } o una lista de ellas.
type Persona = string | { name?: TextoEpub } | null | undefined;

export function nombresDeAutores(autores: Persona | Persona[]): string {
  const lista = Array.isArray(autores) ? autores : [autores];
  return lista
    .map((a) => (typeof a === "string" || !a ? textoEpub(a) : textoEpub(a.name)))
    .filter(Boolean)
    .join(", ");
}

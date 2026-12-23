// «Todas tus notas»: el fichero de todos los libros. Qué entra, en qué orden y cómo se busca.
// Todo puro, sin pantalla. No cuenta nada: registrar no es mostrar.
import { coincide, normalizar, recortar, sinMarkdown, type TipoFiltro } from "./mapa";
import type { Libro } from "./modelo";
import { estaVacia, type Nota } from "./notas";
import { MESES } from "./sorpresa";

export type LibroDeFicha = Pick<Libro, "titulo" | "autor">;

export interface FichaNota {
  nota: Nota;
  titulo: string; // del libro
  cita: string;
  texto: string; // lo que escribió, sin los signos de Markdown
  aMano: boolean;
  tieneNota: boolean; // con texto o con tinta
  epoca: string; // bajo qué rótulo va: «Hoy», «Marzo», «Marzo de 2025»
  dia: string; // «12 de marzo»; vacío si el rótulo ya lo dice
  busqueda: string;
}

export interface FiltrosFichero {
  texto?: string;
  libroId?: string;
  tipos?: readonly TipoFiltro[];
}

// Una cita de varias páginas no debe llenar la pantalla. La búsqueda sí la mira entera.
const LIMITE = 320;

/** Dónde se busca con los ojos: hoy y ayer por su nombre; lo demás, por su mes. En hora local. */
export function epocaDe(iso: string, ahora: Date): Pick<FichaNota, "epoca" | "dia"> {
  const f = new Date(iso);
  const diaDe = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const dias = diaDe(ahora) - diaDe(f);
  if (!(dias > 0)) return { epoca: "Hoy", dia: "" }; // también si el reloj del otro equipo va adelantado
  if (dias === 1) return { epoca: "Ayer", dia: "" };
  const mes = MESES[f.getMonth()];
  const deEsteAno = f.getFullYear() === ahora.getFullYear();
  return {
    epoca: mes[0].toUpperCase() + mes.slice(1) + (deEsteAno ? "" : " de " + f.getFullYear()),
    dia: `${f.getDate()} de ${mes}`,
  };
}

/**
 * Las fichas, de la más reciente a la más antigua. Un subrayado solo es una nota completa y un
 * marcador también cuenta. Solo queda fuera lo que no tendría nada que mostrar.
 */
export function construirFichero(notas: readonly Nota[], libros: ReadonlyMap<string, LibroDeFicha>,
  conTinta: (nota: Nota) => boolean, ahora: Date): FichaNota[] {
  const fichas: FichaNota[] = [];
  for (const nota of notas) {
    // Las de un libro que se quitó de este equipo se conservan, pero aquí no se pueden abrir.
    const libro = libros.get(nota.libroId);
    if (!libro || nota.borrado || nota.autor !== "yo" || nota.tipo === "consulta") continue;
    const cita = nota.ancla?.cita.replace(/\s+/g, " ").trim() ?? "";
    const texto = sinMarkdown(nota.contenido);
    const aMano = conTinta(nota);
    const tieneNota = !estaVacia(nota, aMano);
    if (!cita && !tieneNota && nota.tipo !== "marcador") continue;
    fichas.push({
      nota, titulo: libro.titulo, aMano, tieneNota,
      cita: recortar(cita, LIMITE) ?? "", texto: recortar(texto, LIMITE) ?? "",
      ...epocaDe(nota.creadoEn, ahora),
      // Cada parte en su renglón: una búsqueda no puede empezar en una y terminar en otra.
      busqueda: [cita, texto, nota.capitulo ?? "", libro.titulo, libro.autor].map(normalizar).join("\n"),
    });
  }
  return fichas.sort((a, b) => b.nota.creadoEn.localeCompare(a.nota.creadoEn) || a.nota.id.localeCompare(b.nota.id));
}

/** Todas las palabras, en cualquier orden: «molinos quijote» encuentra la cita y el libro. */
export function filtrarFichero(fichas: readonly FichaNota[], { texto = "", libroId, tipos }: FiltrosFichero): FichaNota[] {
  const palabras = normalizar(texto).split(" ").filter(Boolean);
  return fichas.filter(f => (!libroId || f.nota.libroId === libroId) &&
    (!tipos?.length || tipos.some(t => coincide(t, { tipo: f.nota.tipo, tieneNota: f.tieneNota }))) &&
    palabras.every(p => f.busqueda.includes(p)));
}

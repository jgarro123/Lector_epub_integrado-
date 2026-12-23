// Lo que un EPUB dice de sí mismo para la ficha del libro: editorial, año, sinopsis, temas,
// identificador, capítulos y páginas. Recibe el libro ya abierto por foliate y no importa ese
// motor, para poder probarlo con libros de mentira.
import { listaDeNombres, type Persona } from "./core/biblioteca";
import { estimarPaginas } from "./core/ficha-libro";
import type { DatosEpub } from "./core/modelo";

interface Entrada { label?: string; subitems?: Entrada[] | null }
type Identificador = string | { scheme?: string; value?: string };

/** La parte del libro de foliate que se usa aquí. foliate deja un valor suelto si la lista solo trae uno. */
export interface LibroFoliate {
  metadata?: {
    author?: Persona | Persona[];
    publisher?: Persona | Persona[];
    published?: string;
    description?: string;
    subject?: Persona | Persona[];
    identifier?: string;
    altIdentifier?: Identificador | Identificador[];
  };
  toc?: Entrada[] | null;
  pageList?: Entrada[] | null;
  sections?: { linear?: string; createDocument?(): Promise<Document> }[];
}

// Hay sinopsis que son la contraportada entera: la ficha viaja a Drive y no hace falta tanto.
const MAXIMO_SINOPSIS = 4000;
const MAXIMO_TEMAS = 12;

export async function datosDelEpub(libro: LibroFoliate): Promise<DatosEpub> {
  const m = libro.metadata ?? {};
  const isbn = isbnDe([m.identifier, m.altIdentifier].flat());
  const todos: DatosEpub = {
    autores: listaDeNombres(m.author),
    editorial: listaDeNombres(m.publisher).join(", "),
    publicado: anoDe(m.published),
    sinopsis: textoDeHtml(m.description ?? "").slice(0, MAXIMO_SINOPSIS),
    temas: listaDeNombres(m.subject).slice(0, MAXIMO_TEMAS),
    isbn,
    identificador: isbn ? undefined : m.identifier?.trim().slice(0, 200),
    capitulos: hojas(libro.toc).length,
    paginas: await paginasDe(libro),
  };
  // Lo que falta no se guarda: así la ficha no viaja llena de huecos.
  return Object.fromEntries(Object.entries(todos).filter(([, v]) => Array.isArray(v) ? v.length : v));
}

/** Las entradas del índice que no agrupan a otras: en un libro con partes, sus capítulos. */
function hojas(entradas?: Entrada[] | null): Entrada[] {
  return (entradas ?? []).flatMap(e => e.subitems?.length ? hojas(e.subitems) : [e]);
}

async function paginasDe(libro: LibroFoliate): Promise<DatosEpub["paginas"]> {
  const lista = hojas(libro.pageList);
  if (lista.length) {
    // La última página numerada, y no cuántas hay: el prólogo va en romanos y faltan las blancas.
    const numeros = lista.map(p => p.label?.trim() ?? "").filter(l => /^\d{1,5}$/.test(l)).map(Number);
    return { cuantas: numeros.length ? Math.max(...numeros) : lista.length, reales: true };
  }
  let caracteres = 0;
  for (const seccion of libro.sections ?? []) {
    if (seccion.linear === "no") continue;
    try {
      const doc = await seccion.createDocument?.();
      caracteres += (doc?.body ?? doc?.documentElement)?.textContent?.replace(/\s+/g, " ").trim().length ?? 0;
    } catch {
      // Una sección dañada no impide calcular con las demás.
    }
  }
  return caracteres ? { cuantas: estimarPaginas(caracteres), reales: false } : undefined;
}

/** La fecha puede venir entera, solo con el año o rellena con «0101-01-01», que es la de Calibre cuando no la sabe. */
export function anoDe(fecha = ""): string | undefined {
  return fecha.match(/(?<!\d)(1[4-9]\d\d|20\d\d)(?!\d)/)?.[1];
}

export function isbnDe(candidatos: (Identificador | undefined)[]): string | undefined {
  for (const c of candidatos) {
    const texto = typeof c === "string" ? c : c ? `${c.scheme ?? ""}:${c.value ?? ""}` : "";
    const cifras = texto.replace(/[\s-]/g, "");
    const largo = cifras.match(/(?<!\d)97[89]\d{10}(?!\d)/)?.[0];
    if (largo) return largo;
    // Diez cifras sueltas pueden ser cualquier cosa: solo valen si el libro dice que es un ISBN.
    const corto = /isbn/i.test(cifras) && cifras.match(/(?<!\d)\d{9}[\dX](?![\dX])/i)?.[0];
    if (corto) return corto.toUpperCase();
  }
}

/** Sinopsis sin etiquetas, un párrafo por línea. Suele venir en HTML, y nunca se inserta como tal. */
export function textoDeHtml(html: string): string {
  const conSaltos = html.replace(/\r/g, "").replace(/\n(?!\s*\n)/g, " ")
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)\s*>|<br\s*\/?>/gi, "$&\n");
  const doc = new DOMParser().parseFromString(conSaltos, "text/html");
  doc.querySelectorAll("script, style").forEach(el => el.remove());
  return (doc.body.textContent ?? "").split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

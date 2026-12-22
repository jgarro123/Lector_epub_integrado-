// Las llamadas de nota ([1], *) se leen sin salir de la página. Aquí se decide si un enlace es
// una llamada y se copia el texto de su nota. Los demás enlaces internos son saltos normales.
//
// El texto viene del EPUB, que es un archivo ajeno: se construye de nuevo solo con etiquetas
// de texto y sin ningún atributo, así no puede traer código, estilos ni imágenes.

interface LibroConNotas {
  sections: { createDocument?(): Promise<Document> }[];
  resolveHref(href: string): { index: number; anchor?(doc: Document): unknown } | null;
}

const EPUB = "http://www.idpf.org/2007/ops";
const LARGO_MAXIMO = 1800; // más que esto ya es un capítulo o una lista de notas completa

function funciones(el: Element | null) {
  const tipo = el?.getAttributeNS(EPUB, "type") ?? el?.getAttribute("epub:type") ?? "";
  return new Set((tipo + " " + (el?.getAttribute("role") ?? "")).toLowerCase().split(/\s+/).filter(Boolean));
}

const esRegreso = (el: Element) => {
  const f = funciones(el);
  return f.has("backlink") || f.has("doc-backlink");
};

function esSuperindice(el: Element | null) {
  if (!el) return false;
  if (el.localName === "sup") return true;
  const alineacion = el.ownerDocument.defaultView?.getComputedStyle(el).verticalAlign ?? "";
  return alineacion === "super" || alineacion === "text-top";
}

/** Los EPUB cuidados lo declaran. En los demás la señal es el tamaño: [1], *, un número pequeño. */
export function esLlamada(enlace: Element) {
  if (esRegreso(enlace)) return false;
  const f = funciones(enlace);
  if (["noteref", "doc-noteref", "glossref", "doc-glossref", "biblioref", "doc-biblioref"].some(x => f.has(x))) return true;
  const texto = enlace.textContent?.trim() ?? "";
  if (/^\[\s*[\p{L}\d]{1,4}\s*\]$|^[*†‡§]{1,3}$/u.test(texto)) return true;
  return texto.length <= 5 && (esSuperindice(enlace) || esSuperindice(enlace.firstElementChild) || esSuperindice(enlace.parentElement));
}

const EN_LINEA = new Set(["a", "span", "sup", "sub", "em", "strong", "i", "b", "small", "big"]);

/** El bloque de la nota. Muchos EPUB ponen el destino en el numerito y no en el párrafo. */
function bloqueDe(destino: Element): Element | null {
  let el: Element | null = destino;
  while (el && EN_LINEA.has(el.localName)) el = el.parentElement;
  if (el && el.localName !== "body") return el;
  const siguiente = destino.nextElementSibling;
  return siguiente && !EN_LINEA.has(siguiente.localName) ? siguiente : null;
}

const PERMITIDAS = new Set(["p", "em", "i", "strong", "b", "sup", "sub", "br", "blockquote", "ul", "ol", "li", "cite", "q"]);
const OMITIDAS = new Set(["script", "style", "img", "svg", "math", "audio", "video", "iframe", "object", "h1", "h2", "h3"]);

export function copiarTexto(origen: Node, destino: Node, documento: Document) {
  for (const hijo of Array.from(origen.childNodes)) {
    if (hijo.nodeType === 3) {
      destino.appendChild(documento.createTextNode(hijo.nodeValue ?? ""));
    } else if (hijo.nodeType === 1) {
      const el = hijo as Element;
      if (OMITIDAS.has(el.localName)) continue;
      // El enlace de regreso (↩ o el propio número) no sirve de nada sin haber salido.
      if (el.localName === "a" && (esRegreso(el) || /^[\s\d[\].*†‡§↑↩⏎←^]*$/.test(el.textContent ?? ""))) continue;
      const nuevo = PERMITIDAS.has(el.localName) ? destino.appendChild(documento.createElement(el.localName)) : destino;
      copiarTexto(el, nuevo, documento);
    }
  }
}

/** El texto de la nota, o null si el enlace no es una llamada o no se puede leer aparte. */
export async function leerNotaAlPie(
  libro: LibroConNotas, enlace: Element, href: string, documento = document,
): Promise<DocumentFragment | null> {
  if (!esLlamada(enlace)) return null;
  try {
    const destino = libro.resolveHref(href);
    const doc = destino && await libro.sections[destino.index]?.createDocument?.();
    const el = doc ? destino.anchor?.(doc) as Element | null : null;
    if (el?.nodeType !== 1) return null; // un enlace a un archivo entero no señala ninguna nota
    const bloque = bloqueDe(el);
    const largo = bloque?.textContent?.trim().length ?? 0;
    if (!bloque || !largo || largo > LARGO_MAXIMO) return null;
    const nota = documento.createDocumentFragment();
    copiarTexto(bloque, nota, documento);
    return nota.textContent?.trim() ? nota : null;
  } catch {
    return null; // el salto normal sigue disponible
  }
}

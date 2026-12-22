// El texto de una sección del EPUB en trozos, para buscar en él un pasaje leído en una foto, y el
// camino de vuelta: del resultado a un rango del documento.
import { ubicar, type Trozo } from "./core/pasaje";

// Estas etiquetas van dentro de una frase. Cualquier otra (párrafo, título, celda, salto de línea…)
// separa palabras, aunque en el archivo no haya un espacio entre ellas.
const EN_LINEA = new Set(["a", "abbr", "b", "bdi", "bdo", "big", "cite", "code", "del", "dfn", "em", "font", "i",
  "ins", "kbd", "mark", "q", "s", "samp", "small", "span", "strong", "sub", "sup", "tt", "u", "var", "wbr"]);

export interface TextoSeccion { trozos: Trozo[]; nodos: Text[] }

export function textoDe(doc: Document): TextoSeccion {
  const trozos: Trozo[] = [], nodos: Text[] = [];
  let corta = true;
  const recorrer = (nodo: Node) => {
    for (let hijo = nodo.firstChild; hijo; hijo = hijo.nextSibling) {
      if (hijo.nodeType === Node.TEXT_NODE || hijo.nodeType === Node.CDATA_SECTION_NODE) {
        trozos.push({ texto: (hijo as Text).data, corta });
        nodos.push(hijo as Text);
        corta = false;
      } else if (hijo.nodeType === Node.ELEMENT_NODE) {
        const nombre = (hijo as Element).localName;
        if (nombre === "script" || nombre === "style") continue;
        const bloque = !EN_LINEA.has(nombre);
        corta ||= bloque;
        recorrer(hijo);
        corta ||= bloque;
      }
    }
  };
  // Un EPUB dañado puede traer una sección sin cuerpo.
  recorrer(doc.body ?? doc);
  return { trozos, nodos };
}

/** Cuántos signos abren y cierran lo leído: los mismos se toman del libro. */
export function signosDe(leido: string) {
  const [antes] = leido.trim().match(/^[^\p{L}\p{N}]*/u)!, [despues] = leido.trim().match(/[^\p{L}\p{N}]*$/u)!;
  return { antes: antes.length, despues: despues.length };
}

/** El rango del documento entre dos posiciones de las letras comparadas (ver core/pasaje.ts). */
export function rangoDe(doc: Document, { trozos, nodos }: TextoSeccion, desde: number, hasta: number,
  signos = { antes: 0, despues: 0 }): Range | undefined {
  const lugar = ubicar(trozos, desde, hasta);
  if (!lugar) return;
  const { inicio, fin } = lugar;
  const antes = nodos[inicio.trozo].data.slice(0, inicio.en).match(/[¿¡«“"‘(\[]+$/u)?.[0].length ?? 0;
  const despues = nodos[fin.trozo].data.slice(fin.en).match(/^[.,;:…?!»”"’)\]]+/u)?.[0].length ?? 0;
  const rango = doc.createRange();
  rango.setStart(nodos[inicio.trozo], inicio.en - Math.min(signos.antes, antes));
  rango.setEnd(nodos[fin.trozo], fin.en + Math.min(signos.despues, despues));
  return rango;
}

// Foliate convierte cualquier desplazamiento horizontal en un cambio de página.
// Durante una selección el gesto pertenece al texto, incluido el último touchend.
export const PULSACION_MS = 380;
const BORDE_MS = 420;
export const TOLERANCIA = 10;
const UMBRAL_BORDE = 14;

interface Punto { x: number; y: number }

/** Convierte las coordenadas de pantalla en las del capítulo. El iframe contiene
 * varias columnas y se desplaza hacia la izquierda al avanzar en el libro. */
export function palabra(doc: Document, punto: Punto): Range | null {
  const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
  if (!marco) return null;
  const x = punto.x - marco.left;
  const y = punto.y - marco.top;
  const rango = doc.caretRangeFromPoint(x, y);
  if (!rango || rango.startContainer.nodeType !== Node.TEXT_NODE) return null;
  const nodo = rango.startContainer as Text;
  const i = rango.startOffset;
  const izquierda = nodo.data.slice(0, i).match(/[\p{L}\p{M}\p{N}]+$/u)?.[0] ?? "";
  const derecha = nodo.data.slice(i).match(/^[\p{L}\p{M}\p{N}]+/u)?.[0] ?? "";
  rango.setStart(nodo, i - izquierda.length);
  rango.setEnd(nodo, i + derecha.length);
  return rango;
}

// El rango de la página puede empezar en un título, un párrafo o en mitad de una palabra.
export function primeraPalabra(pagina: Range): Range | null {
  const doc = pagina.startContainer.ownerDocument!;
  const walker = doc.createTreeWalker(pagina.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  let nodo: Node | null = pagina.commonAncestorContainer;
  while (nodo) {
    if (nodo.nodeType === Node.TEXT_NODE && pagina.intersectsNode(nodo)) {
      const inicio = nodo === pagina.startContainer ? pagina.startOffset : 0;
      const fin = nodo === pagina.endContainer ? pagina.endOffset : undefined;
      const texto = (nodo as Text).data.slice(inicio, fin);
      const palabra = /\S+/.exec(texto);
      if (palabra) {
        const rango = doc.createRange();
        rango.setStart(nodo, inicio + palabra.index);
        rango.setEnd(nodo, inicio + palabra.index + palabra[0].length);
        return rango;
      }
    }
    nodo = walker.nextNode();
  }
  return null;
}

export function seleccionarRango(rango: Range) {
  const seleccion = rango.startContainer.ownerDocument!.getSelection();
  seleccion?.removeAllRanges();
  seleccion?.addRange(rango);
}

// Android puede mover sus manijas fuera del WebView y solo comunicar el rango.
// Reconocemos una extensión hacia la última palabra, nunca una selección inicial
// ni el ajuste de la manija izquierda. La página puede acabar con un espacio.
function alcanzaFinal(antes: Range, ahora: Range, pagina: Range) {
  if (antes.startContainer !== ahora.startContainer || antes.startOffset !== ahora.startOffset ||
      ahora.endContainer !== pagina.endContainer || ahora.endContainer.nodeType !== Node.TEXT_NODE ||
      antes.compareBoundaryPoints(Range.END_TO_END, ahora) >= 0) return false;
  const resto = pagina.endOffset - ahora.endOffset;
  return resto === 0 || (resto === 1 && !(ahora.endContainer as Text).data[ahora.endOffset].trim());
}

interface Gesto {
  inicio: Punto;
  pantalla: Punto;
  arrastrando: boolean;
  seleccionando: boolean;
  desdeInicio: boolean;
}

/**
 * Un toque sin arrastre no mueve la página, así que foliate no debe acomodarla al soltar. Si lo
 * hace mientras la página se desliza, la lleva a la más cercana: la que se acaba de dejar.
 * Aquí se cuidan los márgenes; dentro del capítulo lo hace `ArrastreSeleccion`.
 */
export function escucharMargenes(vista: HTMLElement) {
  let inicio: Touch | undefined;
  vista.addEventListener("touchstart", ev => {
    inicio = ev.touches.length === 1 ? ev.touches[0] : undefined;
  }, true);
  vista.addEventListener("touchmove", ev => {
    if (!inicio) return;
    const t = ev.touches[0];
    if (Math.hypot(t.screenX - inicio.screenX, t.screenY - inicio.screenY) >= TOLERANCIA) inicio = undefined;
    // Un temblor del dedo tampoco: dejaría la página corrida unos píxeles.
    else ev.stopImmediatePropagation();
  }, true);
  vista.addEventListener("touchend", ev => {
    if (inicio) ev.stopImmediatePropagation();
    inicio = undefined;
  }, true);
}

export class ArrastreSeleccion {
  private gesto?: Gesto;
  private pulsacion?: ReturnType<typeof setTimeout>;
  private borde?: ReturnType<typeof setTimeout>;
  private manija?: ReturnType<typeof setTimeout>;
  // selectionchange puede llegar después de touchend. No volvemos a interpretar
  // como una manija nativa el último movimiento que produjo la app.
  private generadas = new WeakSet<Range>();
  private esperarSalida = false;

  constructor(
    private pagina: () => Range | undefined,
    private avanzar: () => Promise<void>,
  ) {}

  cancelar() {
    clearTimeout(this.pulsacion);
    clearTimeout(this.manija);
    this.salirDelBorde();
    this.gesto = undefined;
  }

  /** Una selección hecha por la app: no es una manija de Android que llegó al final de la página. */
  seleccionar(rango: Range) {
    this.generadas.add(rango);
    seleccionarRango(rango);
  }

  private salirDelBorde() {
    clearTimeout(this.borde);
    this.borde = undefined;
    this.esperarSalida = false;
  }

  private alBorde(y: number, doc: Document) {
    const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
    if (!marco) return;
    if (y < marco.bottom - UMBRAL_BORDE) {
      if (!this.esperarSalida || y < marco.bottom - 42) this.salirDelBorde();
      return;
    }
    if (this.esperarSalida || this.borde) return;
    this.borde = setTimeout(() => {
      // Una sola página por llegada al borde. Quedarse quieto no dispara una cadena.
      this.esperarSalida = true;
      void this.avanzar();
    }, BORDE_MS);
  }

  escuchar(doc: Document) {
    const captura = { capture: true, passive: false };
    doc.addEventListener("touchstart", (ev) => {
      this.cancelar();
      const t = ev.touches[0];
      const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
      if (ev.touches.length !== 1 || !marco) return;
      const inicio = { x: t.clientX + marco.left, y: t.clientY + marco.top };
      const seleccion = doc.getSelection();
      const activo = !!seleccion && !seleccion.isCollapsed;
      const primerRect = activo ? seleccion.getRangeAt(0).getClientRects()[0] : undefined;
      this.gesto = {
        inicio, pantalla: { x: t.screenX, y: t.screenY }, arrastrando: false, seleccionando: activo,
        desdeInicio: !!primerRect && Math.abs(t.clientX - primerRect.left) < 18 && Math.abs(t.clientY - primerRect.bottom) < 24,
      };
      if (activo || (ev.target as Element).closest("a, button, input, textarea, select")) return;
      this.pulsacion = setTimeout(() => {
        if (!this.gesto || this.gesto.arrastrando || !doc.getSelection()?.isCollapsed) return;
        const rango = palabra(doc, inicio);
        if (!rango || rango.collapsed) return;
        // Un toque en un margen vacío no debe escoger una palabra de otra columna.
        if (!Array.from(rango.getClientRects()).some(r =>
          t.clientX >= r.left - 3 && t.clientX <= r.right + 3 && t.clientY >= r.top - 5 && t.clientY <= r.bottom + 5)) return;
        this.gesto.seleccionando = true;
        seleccionarRango(rango);
      }, PULSACION_MS);
    }, captura);

    doc.addEventListener("touchmove", (ev) => {
      const gesto = this.gesto;
      if (!gesto || ev.touches.length !== 1) return;
      const t = ev.touches[0];
      const dx = t.screenX - gesto.pantalla.x;
      const dy = t.screenY - gesto.pantalla.y;
      if (Math.hypot(dx, dy) >= TOLERANCIA) {
        gesto.arrastrando = true;
        clearTimeout(this.pulsacion);
      }
      if (!gesto.seleccionando && doc.getSelection()?.isCollapsed) {
        if (!gesto.arrastrando) ev.stopImmediatePropagation();
        return;
      }
      gesto.seleccionando = true;
      ev.stopImmediatePropagation();
      if (ev.cancelable) ev.preventDefault();
      if (gesto.arrastrando) this.extender(gesto, { x: gesto.inicio.x + dx, y: gesto.inicio.y + dy });
    }, captura);

    const terminar = (ev: TouchEvent) => {
      const toque = this.gesto && !this.gesto.arrastrando;
      if (toque || this.gesto?.seleccionando || !doc.getSelection()?.isCollapsed) ev.stopImmediatePropagation();
      this.cancelar();
    };
    doc.addEventListener("touchend", terminar, captura);
    doc.addEventListener("touchcancel", terminar, captura);

    // Foliate programa prev/next con 700 ms de retardo incluso si ya se soltó el
    // puntero. Dejamos la selección de teclado al motor y controlamos el arrastre aquí.
    let teclado = false;
    let anterior: Range | undefined;
    doc.addEventListener("keydown", () => { teclado = true; });
    doc.addEventListener("keyup", () => { teclado = false; });
    doc.addEventListener("selectionchange", (ev) => {
      if (!teclado) ev.stopImmediatePropagation();
      const seleccion = doc.getSelection();
      const rango = seleccion && !seleccion.isCollapsed ? seleccion.getRangeAt(0) : undefined;
      if (this.gesto && rango) this.gesto.seleccionando = true;
      clearTimeout(this.manija);
      const pagina = this.pagina();
      if (!teclado && !this.gesto && rango && !this.generadas.has(rango) && anterior && pagina &&
          matchMedia("(pointer: coarse)").matches && alcanzaFinal(anterior, rango, pagina)) {
        this.manija = setTimeout(() => {
          if (this.pagina() === pagina) void this.avanzar();
        }, BORDE_MS);
      }
      anterior = rango?.cloneRange();
    }, true);
    doc.addEventListener("pointermove", (ev) => {
      if (ev.pointerType === "touch" || !(ev.buttons & 1) || doc.getSelection()?.isCollapsed) return;
      const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
      if (marco) this.alBorde(ev.clientY + marco.top, doc);
    });
    doc.addEventListener("pointerup", () => this.salirDelBorde());
    doc.addEventListener("pointercancel", () => this.salirDelBorde());
  }

  private extender(gesto: Gesto, punto: Punto) {
    const pagina = this.pagina();
    const doc = pagina?.startContainer.ownerDocument;
    const seleccion = doc?.getSelection();
    if (!pagina || !doc || !seleccion || seleccion.isCollapsed) return;
    const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
    if (!marco) return;
    if (!gesto.desdeInicio && (this.esperarSalida || punto.y - gesto.inicio.y >= TOLERANCIA)) this.alBorde(punto.y, doc);
    else this.salirDelBorde();
    if (this.esperarSalida) return;
    const rango = seleccion.getRangeAt(0).cloneRange();
    const destino = palabra(doc, punto);
    if (punto.y >= marco.bottom - UMBRAL_BORDE && !gesto.desdeInicio) {
      rango.setEnd(pagina.endContainer, pagina.endOffset);
    } else if (destino && pagina.intersectsNode(destino.startContainer)) {
      if (gesto.desdeInicio) {
        if (pagina.comparePoint(destino.startContainer, destino.startOffset) < 0) return;
        rango.setStart(destino.startContainer, destino.startOffset);
      } else if (destino.compareBoundaryPoints(Range.END_TO_END, pagina) <= 0) {
        rango.setEnd(destino.endContainer, destino.endOffset);
      }
    }
    if (!rango.collapsed) this.seleccionar(rango);
  }
}

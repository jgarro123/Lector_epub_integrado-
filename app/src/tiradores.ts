// Los dos tiradores que ajustan los bordes de un pasaje propuesto. Android solo enseña sus manijas
// cuando la selección nace de un toque; esta la hace la app, así que hay que dibujar unas propias.
// Viven fuera del libro, encima de la página, y mueven la selección palabra por palabra.
import { palabra } from "./arrastre-seleccion";

type Extremo = "inicio" | "fin";

/** La caja del primer o del último carácter del rango, en la pantalla. */
function cajaDe(rango: Range, extremo: Extremo) {
  const doc = rango.startContainer.ownerDocument!;
  const marco = doc.defaultView?.frameElement?.getBoundingClientRect();
  const nodo = extremo === "inicio" ? rango.startContainer : rango.endContainer;
  if (!marco || nodo.nodeType !== Node.TEXT_NODE) return;
  const letra = doc.createRange();
  const en = extremo === "inicio" ? Math.min(rango.startOffset, (nodo as Text).length - 1) : Math.max(0, rango.endOffset - 1);
  letra.setStart(nodo, en);
  letra.setEnd(nodo, en + 1);
  const cajas = letra.getClientRects();
  const caja = cajas[extremo === "inicio" ? 0 : cajas.length - 1];
  return caja && {
    x: marco.left + (extremo === "inicio" ? caja.left : caja.right), arriba: marco.top + caja.top, abajo: marco.top + caja.bottom,
  };
}

export class Tiradores {
  private botones = (["inicio", "fin"] as const).map(extremo => {
    const el = document.createElement("div");
    el.className = "tirador";
    el.dataset.extremo = extremo;
    el.hidden = true;
    el.setAttribute("aria-hidden", "true"); // con el teclado se ajusta con Mayús + flechas
    document.body.append(el);
    this.escuchar(el, extremo);
    return { el, extremo };
  });
  private rango?: Range;

  constructor(private contenedor: HTMLElement, private pagina: () => Range | undefined, private mover: (rango: Range) => void) {
    window.addEventListener("resize", () => requestAnimationFrame(() => this.colocar()));
  }

  mostrar(rango: Range) {
    this.rango = rango;
    this.colocar();
  }

  ocultar() {
    this.rango = undefined;
    for (const { el } of this.botones) el.hidden = true;
  }

  /** Un extremo que cae en otra página no se ve: su tirador tampoco. */
  colocar() {
    if (!this.rango) return;
    const zona = this.contenedor.getBoundingClientRect();
    for (const { el, extremo } of this.botones) {
      const caja = cajaDe(this.rango, extremo);
      el.hidden = !caja || caja.x < zona.left - 1 || caja.x > zona.right + 1 || caja.abajo > zona.bottom + 1 || caja.arriba < zona.top - 1;
      if (!caja || el.hidden) continue;
      el.style.left = caja.x + "px";
      el.style.top = caja.arriba + "px";
      el.style.setProperty("--linea", caja.abajo - caja.arriba + "px");
    }
  }

  private escuchar(el: HTMLElement, extremo: Extremo) {
    // Del dedo al renglón que se ajusta: el tirador cuelga debajo y no tapa la palabra.
    let desvio: { x: number; y: number } | undefined;
    el.addEventListener("pointerdown", ev => {
      const caja = this.rango && cajaDe(this.rango, extremo);
      if (!caja || ev.button) return;
      ev.preventDefault(); // la selección no pierde el foco
      el.setPointerCapture(ev.pointerId);
      desvio = { x: caja.x + (extremo === "inicio" ? 1 : -1) - ev.clientX, y: (caja.arriba + caja.abajo) / 2 - ev.clientY };
    });
    el.addEventListener("pointermove", ev => {
      if (desvio) this.ajustar(extremo, ev.clientX + desvio.x, ev.clientY + desvio.y);
    });
    const soltar = () => { desvio = undefined; };
    el.addEventListener("pointerup", soltar);
    el.addEventListener("pointercancel", soltar);
  }

  private ajustar(extremo: Extremo, x: number, y: number) {
    const pagina = this.pagina();
    if (!this.rango || !pagina) return;
    const doc = this.rango.startContainer.ownerDocument!;
    const destino = palabra(doc, { x, y });
    // Más allá del margen el navegador devuelve una palabra de otra página.
    if (!destino || destino.collapsed || !pagina.isPointInRange(destino.startContainer, destino.startOffset)) return;
    const nuevo = this.rango.cloneRange();
    if (extremo === "inicio") {
      if (destino.compareBoundaryPoints(Range.END_TO_START, this.rango) >= 0) return; // al otro lado del final
      nuevo.setStart(destino.startContainer, destino.startOffset);
    } else {
      if (destino.compareBoundaryPoints(Range.START_TO_END, this.rango) <= 0) return;
      nuevo.setEnd(destino.endContainer, destino.endOffset);
    }
    if (nuevo.compareBoundaryPoints(Range.START_TO_START, this.rango) || nuevo.compareBoundaryPoints(Range.END_TO_END, this.rango)) {
      this.mover(nuevo);
    }
  }
}

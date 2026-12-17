// Envoltorio del motor de lectura foliate-js.
// foliate-js define el elemento <foliate-view>, que sabe abrir un EPUB y paginarlo.
// Además de mostrar el libro, aquí se gestionan la selección de texto y las marcas
// (subrayados) que dibuja foliate encima del texto.
import "foliate-js/view.js";
import { colorDeTrazo } from "./tema-libro";
import { Overlayer } from "foliate-js/overlayer.js";
import { collapse } from "foliate-js/epubcfi.js";
import { ArrastreSeleccion, primeraPalabra, seleccionarRango } from "./arrastre-seleccion";
import type { Ancla, EstiloMarca } from "./core/notas";

// foliate-js está escrito en JavaScript y no trae "tipos" de TypeScript.
// Aquí describimos solo la parte que usamos, para que TypeScript nos ayude a no equivocarnos.
export interface Ubicacion {
  fraction?: number; // avance en el libro, de 0 a 1
  cfi?: string; // posición exacta en formato estándar EPUB (CFI)
  range?: Range; // texto visible de esta página
  tocItem?: { label?: string }; // capítulo actual según el índice
  section?: { current: number }; // índice del documento en el EPUB
}

interface Anotacion {
  value: string; // foliate llama "value" al CFI de la anotación
}

interface VistaFoliate extends HTMLElement {
  open(libro: Blob): Promise<void>;
  init(opciones: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
  close(): void;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  next(): Promise<void>;
  goTo(destino: string | number): Promise<unknown>;
  resolveCFI(cfi: string): { index: number };
  lastLocation?: Ubicacion;
  getCFI(index: number, range?: Range): string;
  addAnnotation(anotacion: Anotacion): Promise<unknown>;
  deleteAnnotation(anotacion: Anotacion): Promise<unknown>;
  book: { metadata?: { title?: string | Record<string, string> } };
  renderer: HTMLElement & {
    setStyles?(css: string): void;
    atEnd?: boolean;
    page?: number;
    pages?: number;
  };
}

/** Solo al tocar una herramienta calculamos el CFI y el contexto del pasaje. */
export type Seleccion = () => Ancla;

/** Cómo se dibuja una marca. */
export type Marca =
  | { cfi: string; estilo: "margen" }
  | { cfi: string; estilo: EstiloMarca; color: string };

export interface EventosLector {
  alMoverse(ubicacion: Ubicacion): void;
  alSeleccionar?(seleccion: Seleccion | null): void; // null = ya no hay nada seleccionado
  alTocarMarca?(cfi: string): void;
}

// Cuántos caracteres de contexto se guardan antes y después de la cita (prefijo y sufijo).
const CONTEXTO = 40;

export class Lector {
  private vista: VistaFoliate | null = null;
  // CSS que tiñe el interior del libro con el tema (lo da tema-libro.ts a través de main.ts).
  private estilos = "";
  // Márgenes, separación, ancho de columna y columnas (los da el panel «Aa», ver tipografia.ts).
  private disposicion: Record<string, string> = { margin: "40px", gap: "6%", "max-inline-size": "720px" };
  private marcas = new Map<string, Marca>(); // por cfi
  private ultimaFraccion = 0; // dónde se está leyendo: sirve de fracción aproximada al subrayar
  private docSeleccion: Document | null = null; // documento (capítulo) con la selección actual
  private fraccionInicio = 0;
  private tramos: Ancla[] = [];
  private avanzando = false;
  private esperaSeleccion?: ReturnType<typeof setTimeout>;
  private arrastre = new ArrastreSeleccion(
    () => this.avanzando ? undefined : this.vista?.lastLocation?.range,
    () => this.continuarSeleccion(),
  );
  private eventos: EventosLector;

  constructor(
    private contenedor: HTMLElement,
    eventos: EventosLector | ((ubicacion: Ubicacion) => void),
  ) {
    this.eventos = typeof eventos === "function" ? { alMoverse: eventos } : eventos;
  }

  /** Abre un libro y, si se indica, salta a la última posición guardada. Devuelve el título. */
  async abrir(archivo: Blob, posicion?: string, marcas: Marca[] = []): Promise<string> {
    this.cerrar();
    this.ultimaFraccion = 0;
    this.marcas = new Map(marcas.map((m) => [m.cfi, m]));

    const vista = document.createElement("foliate-view") as VistaFoliate;
    this.contenedor.replaceChildren(vista);
    vista.addEventListener("relocate", (e) => {
      if (!vista.isConnected) return;
      const ubicacion = (e as CustomEvent<Ubicacion>).detail;
      // Mientras calcula el diseño, foliate puede emitir NaN en la primera
      // reubicación. Esperar la siguiente evita contaminar todo el día de lectura.
      if (ubicacion.fraction !== undefined) {
        if (!Number.isFinite(ubicacion.fraction)) return;
        this.ultimaFraccion = fraccionValida(ubicacion.fraction);
      }
      this.eventos.alMoverse(ubicacion);
    });
    // Cada capítulo se carga en su propio documento: le enseñamos a responder a las flechas
    // del teclado y a avisar cuando se selecciona texto.
    vista.addEventListener("load", (e) => {
      const { doc, index } = (e as CustomEvent<{ doc: Document; index: number }>).detail;
      doc.addEventListener("keydown", (ev) => this.teclado(ev));
      this.escucharSeleccion(doc, index);
      this.arrastre.escuchar(doc);
    });
    // foliate pide las marcas de cada capítulo cuando lo dibuja: se las damos todas y él
    // pinta solo las que caen en ese capítulo.
    vista.addEventListener("create-overlay", () => {
      for (const marca of this.marcas.values()) void vista.addAnnotation({ value: marca.cfi });
    });
    // Cómo se dibuja cada marca según su estilo: fondo, línea inferior u ondulado.
    vista.addEventListener("draw-annotation", (e) => {
      const { draw, annotation } = (e as CustomEvent).detail;
      const marca = this.marcas.get(annotation.value);
      if (!marca) return;
      if (marca.estilo === "margen") {
        draw((rects: DOMRectList) => dibujarMargen(rects, () => this.eventos.alTocarMarca?.(marca.cfi)));
        return;
      }
      // Las líneas finas se dibujan con un color que destaque sobre el papel (ver tema-libro.ts).
      if (marca.estilo === "linea") draw(Overlayer.underline, { color: colorDeTrazo(marca.color), width: 2 });
      else if (marca.estilo === "ondulado") draw(Overlayer.squiggly, { color: colorDeTrazo(marca.color), width: 2 });
      else draw(Overlayer.highlight, { color: marca.color });
    });
    // Tocar una marca: foliate nos dice cuál.
    vista.addEventListener("show-annotation", (e) => {
      this.eventos.alTocarMarca?.((e as CustomEvent<{ value: string }>).detail.value);
    });

    await vista.open(archivo);
    if (!vista.isConnected) {
      vista.close();
      return "";
    }
    vista.renderer.setAttribute("flow", "paginated");
    for (const [nombre, valor] of Object.entries(this.disposicion)) vista.renderer.setAttribute(nombre, valor);
    vista.renderer.setStyles?.(this.estilos);
    await vista.init({ lastLocation: posicion, showTextStart: !posicion });

    // Si se volvió a la biblioteca durante init, no reemplazar la nueva vista.
    if (!vista.isConnected) {
      vista.close();
      return "";
    }
    this.vista = vista;
    return tituloDe(vista);
  }

  /** El CFI sin rango identifica la sección aunque cambie la página o el tamaño de letra. */
  capituloActual() {
    const ubicacion = this.vista?.lastLocation;
    const index = ubicacion?.section?.current;
    if (!this.vista || index === undefined) return null;
    return {
      cfi: this.vista.getCFI(index),
      fraccion: fraccionValida(ubicacion?.fraction),
      etiqueta: ubicacion?.tocItem?.label || `Capítulo ${index + 1}`,
    };
  }

  /** Un marcador apunta al inicio del texto visible. El número de página cambia
   * con la letra o al girar el dispositivo, pero ese punto del EPUB sigue ahí. */
  paginaActual(): { ancla: Ancla; capitulo: string } | null {
    const posicion = this.vista?.lastLocation;
    if (!posicion?.cfi) return null;
    const capitulo = this.capituloActual()?.etiqueta ?? "Página";
    const texto = posicion.range?.toString().replace(/\s+/g, " ").trim() ?? "";
    const inicio = texto.startsWith(capitulo) ? texto.slice(capitulo.length).trimStart() : texto;
    const cita = inicio.length > 85 ? inicio.slice(0, 85).trimEnd() + "…" : inicio;
    return {
      capitulo,
      ancla: { cfi: collapse(posicion.cfi), fraccion: fraccionValida(posicion.fraction), cita, prefijo: "", sufijo: "" },
    };
  }

  ubicacionActual() {
    return this.vista?.lastLocation?.cfi;
  }

  async irAMarcador(cfi: string) {
    const vista = this.vista;
    if (!vista) return;
    // Las páginas sin un rango de texto solo proporcionan el CFI de su sección.
    const destino = cfi.includes("!") ? cfi : vista.resolveCFI(cfi).index;
    if (!await vista.goTo(destino)) throw new Error("No se encontró la página del marcador.");
  }

  /** Dibuja (o vuelve a dibujar, si cambió de color o estilo) una marca. */
  async ponerMarca(marca: Marca) {
    this.marcas.set(marca.cfi, marca);
    await this.vista?.addAnnotation({ value: marca.cfi });
  }

  async quitarMarca(cfi: string) {
    this.marcas.delete(cfi);
    await this.vista?.deleteAnnotation({ value: cfi });
  }

  /** Quita la selección de texto (por ejemplo, después de subrayar). */
  limpiarSeleccion() {
    clearTimeout(this.esperaSeleccion);
    this.arrastre.cancelar();
    this.tramos = [];
    this.docSeleccion?.getSelection()?.removeAllRanges();
    this.docSeleccion = null;
    this.eventos.alSeleccionar?.(null);
  }

  get puedeContinuarSeleccion() {
    return !!this.docSeleccion && !!this.vista?.lastLocation?.range && !this.vista.renderer.atEnd;
  }

  /** Un rango puede abarcar muchas páginas, pero no dos documentos. Antes de
   * descargar un capítulo guardamos su tramo para unirlos en una sola nota. */
  async continuarSeleccion() {
    const vista = this.vista;
    const pagina = vista?.lastLocation;
    const doc = this.docSeleccion;
    const seleccion = doc?.getSelection();
    if (!vista || !pagina?.range || !doc || !seleccion || seleccion.isCollapsed ||
        this.avanzando || !this.puedeContinuarSeleccion) return;
    const inicio = seleccion.getRangeAt(0).cloneRange();
    const { page, pages } = vista.renderer;
    let tramo: Ancla | undefined;
    if (page !== undefined && pages !== undefined && page >= pages - 2 && pagina.section) {
      inicio.setEnd(pagina.range.endContainer, pagina.range.endOffset);
      tramo = anclar(vista, pagina.section.current, inicio, this.fraccionInicio);
    }
    clearTimeout(this.esperaSeleccion);
    this.avanzando = true;
    // Foliate mantiene next() pendiente un instante después de mostrar la
    // página. Desde el primer fotograma ya debe responder al dedo en esa página.
    const extender = () => {
      if (!this.avanzando || this.vista !== vista || this.docSeleccion !== doc) return;
      const nueva = vista.lastLocation;
      if (!nueva?.range || !nueva.section || nueva.cfi === pagina.cfi) return;
      if (tramo && nueva.section.current === pagina.section?.current) return;
      const rango = primeraPalabra(nueva.range);
      if (!rango) return;
      if (rango.startContainer.ownerDocument === doc) {
        rango.setStart(inicio.startContainer, inicio.startOffset);
      } else if (tramo) {
        this.tramos.push(tramo);
        this.fraccionInicio = fraccionValida(nueva.fraction ?? this.ultimaFraccion);
      }
      seleccionarRango(rango);
      this.leerSeleccion(rango.startContainer.ownerDocument!, nueva.section.current);
      this.avanzando = false;
    };
    vista.addEventListener("relocate", extender);
    try {
      await vista.next();
    } finally {
      vista.removeEventListener("relocate", extender);
      this.avanzando = false;
    }
  }

  /** En horizontal el libro llega hasta los bordes. El extremo que se mueve es el
   * foco de la selección, incluso si se arrastra desde abajo hacia arriba. */
  seleccionEnMitadInferior(): boolean {
    const seleccion = this.docSeleccion?.getSelection();
    if (!seleccion?.rangeCount || !seleccion.focusNode) return false;
    const rango = seleccion.getRangeAt(0);
    const rects = rango.getClientRects();
    const alInicio = seleccion.focusNode === rango.startContainer && seleccion.focusOffset === rango.startOffset;
    const extremo = rects[alInicio ? 0 : rects.length - 1];
    const marco = this.docSeleccion?.defaultView?.frameElement?.getBoundingClientRect();
    return !!extremo && (marco?.top ?? 0) + extremo.top + extremo.height / 2 > window.innerHeight / 2;
  }

  /** Cambia los estilos del libro (por ejemplo, al pasar de claro a oscuro) sin cerrarlo. */
  /** Cambia la disposición de la página (márgenes, columnas…) sin cerrar el libro. */
  ponerDisposicion(atributos: Record<string, string>) {
    this.disposicion = atributos;
    if (this.vista) for (const [nombre, valor] of Object.entries(atributos)) this.vista.renderer.setAttribute(nombre, valor);
  }

  ponerEstilos(css: string) {
    this.estilos = css;
    this.vista?.renderer.setStyles?.(css);
  }

  anterior() {
    return this.vista?.goLeft();
  }

  siguiente() {
    return this.vista?.goRight();
  }

  teclado(ev: KeyboardEvent) {
    if (ev.shiftKey && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) return;
    if (ev.key === "Escape" && this.docSeleccion) this.limpiarSeleccion();
    if (ev.key === "PageDown" && this.docSeleccion) {
      ev.preventDefault();
      void this.continuarSeleccion();
      return;
    }
    if (ev.key === "ArrowLeft" || ev.key === "PageUp") this.anterior();
    if (ev.key === "ArrowRight" || ev.key === "PageDown" || ev.key === " ") this.siguiente();
  }

  // El siguiente toque ya tiene que actuar sobre el último ajuste de las manijas.
  private escucharSeleccion(doc: Document, index: number) {
    // La captura llega antes del paginador. Así la selección no programa un
    // retroceso en paralelo con el avance que decide ArrastreSeleccion.
    doc.addEventListener("selectionchange", () => {
      if (this.avanzando || !doc.defaultView?.frameElement?.isConnected) return;
      clearTimeout(this.esperaSeleccion);
      // Al tocar la paleta Android puede quitar la selección antes de enviar el
      // clic. Damos margen a ese clic antes de ocultar la barra.
      if (!doc.getSelection()?.isCollapsed) this.leerSeleccion(doc, index);
      else this.esperaSeleccion = setTimeout(() => this.leerSeleccion(doc, index), 250);
    }, true);
  }

  private leerSeleccion(doc: Document, index: number) {
    const seleccion = doc.getSelection();
    const cita = seleccion?.toString().trim();
    if (!seleccion || seleccion.isCollapsed || !cita || !this.vista) {
      if (this.docSeleccion === doc) {
        this.docSeleccion = null;
        this.tramos = [];
        this.eventos.alSeleccionar?.(null);
      }
      return;
    }
    const rango = seleccion.getRangeAt(0).cloneRange();
    const vista = this.vista;
    if (!this.docSeleccion) this.fraccionInicio = this.ultimaFraccion;
    const fraccion = this.fraccionInicio;
    const tramos = this.tramos.slice();
    this.docSeleccion = doc;
    // Leer el contexto recorre el capítulo. No lo hacemos en cada movimiento del dedo.
    this.eventos.alSeleccionar?.(() => {
      const ultimo = anclar(vista, index, rango, fraccion, cita);
      if (!tramos.length) return ultimo;
      return {
        ...tramos[0],
        continuaciones: [...tramos.slice(1), ultimo].map((t) => t.cfi),
        cita: [...tramos, ultimo].map((t) => t.cita).join("\n\n"),
        sufijo: ultimo.sufijo,
      };
    });
  }

  cerrar() {
    clearTimeout(this.esperaSeleccion);
    this.arrastre.cancelar();
    this.tramos = [];
    this.vista?.close();
    // Durante open o init el elemento ya está montado, pero aún no es this.vista.
    this.contenedor.replaceChildren();
    this.vista = null;
    this.docSeleccion = null;
  }
}

function fraccionValida(valor = 0) {
  return Number.isFinite(valor) ? Math.max(0, Math.min(1, valor)) : 0;
}

function anclar(vista: VistaFoliate, index: number, rango: Range, fraccion: number, cita = rango.toString().trim()): Ancla {
  return {
    cfi: vista.getCFI(index, rango),
    fraccion,
    cita,
    ...contexto(rango, rango.startContainer.ownerDocument!),
  };
}

// Foliate detecta toques sobre las palabras. Como el punto queda a su izquierda,
// le damos su propia zona de toque transparente, también al volver a paginar.
function dibujarMargen(rects: DOMRectList, abrir: () => void): SVGCircleElement {
  const punto = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  const linea = Array.from(rects).find((rect) => rect.width && rect.height);
  if (!linea) return punto;
  punto.setAttribute("cx", String(Math.max(4, linea.left - 10)));
  punto.setAttribute("cy", String(linea.top + linea.height / 2));
  punto.setAttribute("r", "3");
  punto.setAttribute("fill", "currentColor");
  punto.setAttribute("stroke", "transparent");
  punto.setAttribute("stroke-width", "16");
  punto.style.pointerEvents = "all";
  punto.style.cursor = "pointer";
  punto.setAttribute("aria-label", "Abrir nota al margen");
  punto.setAttribute("role", "button");
  punto.setAttribute("tabindex", "0");
  punto.addEventListener("click", abrir);
  punto.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      abrir();
    }
  });
  return punto;
}

// Unas palabras antes y después de la selección: si algún día el CFI falla (por ejemplo,
// con otra edición), permiten volver a encontrar el texto.
function contexto(rango: Range, doc: Document): { prefijo: string; sufijo: string } {
  const antes = doc.createRange();
  antes.selectNodeContents(doc.body);
  antes.setEnd(rango.startContainer, rango.startOffset);
  const despues = doc.createRange();
  despues.selectNodeContents(doc.body);
  despues.setStart(rango.endContainer, rango.endOffset);
  const limpio = (t: string) => t.replace(/\s+/g, " ");
  return {
    prefijo: limpio(antes.toString()).slice(-CONTEXTO).trimStart(),
    sufijo: limpio(despues.toString()).slice(0, CONTEXTO).trimEnd(),
  };
}

// El título puede venir como texto o como un objeto con un título por idioma.
function tituloDe(vista: VistaFoliate): string {
  const t = vista.book.metadata?.title;
  if (!t) return "Sin título";
  if (typeof t === "string") return t;
  return Object.values(t)[0] ?? "Sin título";
}

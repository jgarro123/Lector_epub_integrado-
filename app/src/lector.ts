// Envoltorio del motor de lectura foliate-js.
// foliate-js define el elemento <foliate-view>, que sabe abrir un EPUB y paginarlo.
// Además de mostrar el libro, aquí se gestionan la selección de texto y las marcas
// (subrayados) que dibuja foliate encima del texto.
import "foliate-js/view.js";
import { colorDeTrazo } from "./tema-libro";
import { Overlayer } from "foliate-js/overlayer.js";
import { collapse } from "foliate-js/epubcfi.js";
import { esToqueCentral } from "./core/navegacion";
import { ArrastreSeleccion, escucharMargenes, primeraPalabra, seleccionarRango, PULSACION_MS, TOLERANCIA } from "./arrastre-seleccion";
import { grupoDeSeccion, masAdelante, type Coincidencia, type GrupoBusqueda } from "./core/busqueda";
import type { CapituloLibro } from "./core/mapa";
import type { Ancla, EstiloMarca, Nota } from "./core/notas";
import { buscarPasaje, prepararSeccion, type SeccionPreparada } from "./core/pasaje";
import { RuedaPagina } from "./core/rueda";
import { Saltos, type EstadoSalto, type Partida } from "./core/saltos";
import { leerNotaAlPie } from "./nota-al-pie";
import { rangoDe, signosDe, textoDe } from "./texto-libro";
import { Tiradores } from "./tiradores";

// foliate-js está escrito en JavaScript y no trae "tipos" de TypeScript.
// Aquí describimos solo la parte que usamos, para que TypeScript nos ayude a no equivocarnos.
export interface Ubicacion {
  fraction?: number; // avance en el libro, de 0 a 1
  cfi?: string; // posición exacta en formato estándar EPUB (CFI)
  range?: Range; // texto visible de esta página
  tocItem?: { label?: string; href?: string }; // capítulo actual según el índice
  section?: { current: number }; // índice del documento en el EPUB
}

interface Anotacion {
  value: string; // foliate llama "value" al CFI de la anotación
}

interface EntradaIndice {
  label?: string;
  href?: string;
  subitems?: EntradaIndice[];
}

/** Una línea del índice que se muestra en pantalla. */
export interface LineaIndice {
  etiqueta: string;
  href?: string; // las entradas sin destino solo agrupan a las que llevan debajo
  nivel: number;
  actual: boolean;
}

interface VistaFoliate extends HTMLElement {
  open(libro: Blob): Promise<void>;
  init(opciones: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
  close(): void;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  next(): Promise<void>;
  prev(): Promise<void>;
  goTo(destino: string | number): Promise<unknown>;
  goToFraction(fraccion: number): Promise<void>;
  resolveCFI(cfi: string): { index: number; anchor?: (doc: Document) => Range };
  lastLocation?: Ubicacion;
  getCFI(index: number, range?: Range): string;
  addAnnotation(anotacion: Anotacion): Promise<unknown>;
  deleteAnnotation(anotacion: Anotacion): Promise<unknown>;
  getSectionFractions(): number[];
  search(opciones: {
    query: string; matchCase: boolean; matchDiacritics: boolean; matchWholeWords: boolean;
    drawOptions: { color: string; width: number };
  }): AsyncIterable<{ progress: number } | { label: string; subitems: Coincidencia[] } | "done">;
  clearSearch(): void;
  book: {
    dir?: string;
    metadata?: { title?: string | Record<string, string> };
    toc?: EntradaIndice[];
    sections: { createDocument?(): Promise<Document>; linear?: string }[];
    resolveHref(href: string): { index: number; anchor?(doc: Document): unknown } | null;
  };
  renderer: HTMLElement & {
    getContents(): { doc: Document; index: number; overlayer?: {
      hitTest(ev: MouseEvent): [string?];
      add(clave: string, rango: Range, dibujar: (cajas: DOMRectList) => SVGElement): void;
      remove(clave: string): void;
    } }[];
    setStyles?(css: string): void;
    atEnd?: boolean;
    page?: number;
    pages?: number;
  };
}

/** Solo al tocar una herramienta calculamos el CFI y el contexto del pasaje. */
export type Seleccion = () => Ancla;

/** Un sitio del libro que se parece a lo leído en una foto. */
export interface PasajeEncontrado {
  cfi: string;
  parecido: number; // de 0 a 1
  capitulo: string;
  adelante: boolean; // más allá de donde va la lectura
  extracto: { pre: string; match: string; post: string };
}

// Cuántos sitios se ofrecen para elegir. Más no caben en la pantalla ni en la paciencia.
const MAXIMO_PASAJES = 8;

/** Cómo se dibuja una marca. */
export type Marca =
  | { cfi: string; estilo: "margen" }
  | { cfi: string; estilo: EstiloMarca; color: string };

export interface EventosLector {
  alMoverse(ubicacion: Ubicacion): void;
  alSeleccionar?(seleccion: Seleccion | null): void; // null = ya no hay nada seleccionado
  alTocarMarca?(cfi: string): void;
  alTocarCentro?(): void;
  alTocarLado?(): void;
  /** Se pidió otra página con un botón, una tecla o la rueda, y todavía no ha terminado de llegar. */
  alEmpezarPagina?(): void;
  /**
   * `manual`: la pasó la persona. También cambia al girar, al saltar o al cambiar la letra.
   * `avisada`: antes hubo un alEmpezarPagina.
   */
  alPasarPagina?(manual: boolean, avisada: boolean): void;
  alCambiarSalto?(estado: EstadoSalto): void;
  /** Se volvió de un salto después de haber leído allí: el avance regresa a donde iba. */
  alRecuperarLectura?(partida: Partida): void;
  alAbrirNotaAlPie?(nota: DocumentFragment, irAlli: () => Promise<void>): void;
  alPedirNotas?(): void;
  alPedirBusqueda?(): void;
  alPulsarEscape?(): boolean;
  hayPanel?(): boolean;
}

// Las páginas sin un rango de texto solo proporcionan el CFI de su sección.
function destinoDe(vista: VistaFoliate, destino: string | number) {
  const soloSeccion = typeof destino === "string" && destino.startsWith("epubcfi(") && !destino.includes("!");
  return soloSeccion ? vista.resolveCFI(destino).index : destino;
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
  private saltos = new Saltos();
  private rueda = new RuedaPagina();
  private pausaLectura = false;
  private fracciones: number[] = [];
  private longitud?: Promise<number>;
  private consulta?: symbol;
  private texto?: Promise<SeccionPreparada[]>; // para buscar lo leído en una foto; se olvida al cerrar
  private ultimaFraccion = 0; // dónde se está leyendo: sirve de fracción aproximada al subrayar
  private docSeleccion: Document | null = null; // documento (capítulo) con la selección actual
  private fraccionInicio = 0;
  private tramos: Ancla[] = [];
  private avanzando = false;
  private pasando: Promise<void> = Promise.resolve();
  private girando = false; // entre pedir una página y verla en su sitio
  private esperaSeleccion?: ReturnType<typeof setTimeout>;
  private arrastre = new ArrastreSeleccion(
    () => this.avanzando ? undefined : this.vista?.lastLocation?.range,
    () => this.continuarSeleccion(),
  );
  // Solo con un pasaje propuesto por la app: una selección hecha con el dedo ya tiene sus manijas.
  private propuesta = false;
  private tiradores: Tiradores;
  private eventos: EventosLector;

  constructor(
    private contenedor: HTMLElement,
    eventos: EventosLector | ((ubicacion: Ubicacion) => void),
  ) {
    this.eventos = typeof eventos === "function" ? { alMoverse: eventos } : eventos;
    this.tiradores = new Tiradores(contenedor, () => this.avanzando ? undefined : this.vista?.lastLocation?.range,
      rango => this.arrastre.seleccionar(rango));
  }

  /** Abre un libro y, si se indica, salta a la última posición guardada. Devuelve el título. */
  async abrir(archivo: Blob, posicion?: string, marcas: Marca[] = []): Promise<string> {
    this.cerrar();
    this.ultimaFraccion = 0;
    this.marcas = new Map(marcas.map((m) => [m.cfi, m]));

    const vista = document.createElement("foliate-view") as VistaFoliate;
    this.contenedor.replaceChildren(vista);
    let motivo: string | undefined;
    let paginaAnterior: number | undefined;
    let seccionAnterior: number | undefined;
    vista.addEventListener("relocate", (e) => {
      if (!vista.isConnected) return;
      const ubicacion = (e as CustomEvent<Ubicacion>).detail;
      // Mientras calcula el diseño, foliate puede emitir NaN en la primera
      // reubicación. Esperar la siguiente evita contaminar todo el día de lectura.
      if (ubicacion.fraction !== undefined) {
        if (!Number.isFinite(ubicacion.fraction)) return;
        this.ultimaFraccion = fraccionValida(ubicacion.fraction);
      }
      // También hay relocate al terminar de cargar una fuente o al soltar el dedo
      // en la misma página. Esos avisos no deben cerrar las barras recién abiertas.
      const pagina = vista.renderer.page;
      const seccion = ubicacion.section?.current;
      if (this.vista === vista && (pagina !== paginaAnterior || seccion !== seccionAnterior)) {
        // La navegación, el cambio de fuente y el giro también emiten relocate.
        // Solo una página pedida por la persona termina la consulta. Desde ahí
        // vuelve a contar la lectura, pero «Volver» sigue disponible.
        const manual = !this.avanzando && (motivo === "page" || motivo === "snap");
        if (this.pausaLectura && manual) {
          this.pausaLectura = false;
          this.saltos.leer();
          this.eventos.alCambiarSalto?.(this.saltos.estado);
        }
        this.eventos.alPasarPagina?.(manual, this.girando);
      }
      paginaAnterior = pagina;
      seccionAnterior = seccion;
      this.tiradores.colocar();
      this.eventos.alMoverse(ubicacion);
    });
    // Cada capítulo se carga en su propio documento: le enseñamos a responder a las flechas
    // del teclado y a avisar cuando se selecciona texto.
    vista.addEventListener("load", (e) => {
      const { doc, index } = (e as CustomEvent<{ doc: Document; index: number }>).detail;
      doc.addEventListener("keydown", (ev) => this.teclado(ev));
      this.escucharToques(doc, vista);
      this.escucharSeleccion(doc, index);
      this.arrastre.escuchar(doc);
      doc.addEventListener("wheel", ev => this.girarRueda(ev), { passive: true });
    });
    // El iframe no comparte sus eventos: los márgenes de la página se escuchan aparte.
    vista.addEventListener("wheel", ev => this.girarRueda(ev), { passive: true });
    escucharMargenes(vista);
    // Los márgenes y la separación entre columnas quedan fuera del iframe.
    vista.addEventListener("click", ev => {
      if (!ev.defaultPrevented && !this.docSeleccion && ev.detail) this.tocar(vista, ev.clientX);
    });
    // Foliate iría directamente al destino y ese movimiento contaría como lectura.
    // Un enlace interno es una consulta: se abre como nota al pie o como un salto.
    vista.addEventListener("link", ev => {
      if (ev.defaultPrevented) return;
      ev.preventDefault();
      const { a, href } = (ev as CustomEvent<{ a: Element; href: string }>).detail;
      void this.abrirEnlace(vista, a, href);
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
    // La vista omite el motivo al retransmitir el evento del paginador.
    // En captura lo leemos antes de que foliate avise a la aplicación.
    vista.renderer.addEventListener("relocate", ev => {
      motivo = (ev as CustomEvent<{ reason: string }>).detail.reason;
    }, true);
    vista.renderer.setAttribute("flow", "paginated");
    // La página termina de deslizarse en vez de saltar al soltar el dedo.
    vista.renderer.toggleAttribute("animated", !matchMedia("(prefers-reduced-motion: reduce)").matches);
    for (const [nombre, valor] of Object.entries(this.disposicion)) vista.renderer.setAttribute(nombre, valor);
    vista.renderer.setStyles?.(this.estilos);
    await vista.init({ lastLocation: posicion, showTextStart: !posicion });

    // Si se volvió a la biblioteca durante init, no reemplazar la nueva vista.
    if (!vista.isConnected) {
      vista.close();
      return "";
    }
    this.vista = vista;
    // getSectionFractions suma un épsilon para navegar. Aquí necesitamos los límites reales.
    this.fracciones = vista.getSectionFractions().map(f => fraccionValida(f - Number.EPSILON));
    return tituloDe(vista);
  }

  capitulos(): CapituloLibro[] {
    const vista = this.vista;
    const porInicio = new Map<number, CapituloLibro>();
    if (!vista) return [];
    const recorrer = (entradas: EntradaIndice[]) => {
      for (const { href, label, subitems } of entradas) {
        if (href && label?.trim()) {
          let fraccion: number | undefined;
          try {
            const destino = vista.book.resolveHref(href);
            if (destino) fraccion = this.fracciones[destino.index];
          } catch {
            // Hay índices con escapes de URL incompletos. Se omite solo esa entrada.
          }
          // El paginador mide secciones, no fragmentos dentro de un mismo XHTML.
          if (fraccion !== undefined && fraccion < 1 && !porInicio.has(fraccion)) {
            porInicio.set(fraccion, { etiqueta: label.trim(), fraccion, href });
          }
        }
        if (subitems) recorrer(subitems);
      }
    };
    recorrer(vista.book.toc ?? []);
    return [...porInicio.values()].sort((a, b) => a.fraccion - b.fraccion);
  }

  /** El índice del EPUB tal como viene, con sus niveles y el capítulo actual señalado. */
  indice(): LineaIndice[] {
    const actual = this.vista?.lastLocation?.tocItem;
    const lineas: LineaIndice[] = [];
    const recorrer = (entradas: EntradaIndice[], nivel: number) => {
      for (const entrada of entradas) {
        const etiqueta = entrada.label?.trim();
        if (etiqueta) lineas.push({ etiqueta, href: entrada.href, nivel, actual: !!actual && entrada === actual });
        if (entrada.subitems) recorrer(entrada.subitems, etiqueta ? nivel + 1 : nivel);
      }
    };
    recorrer(this.vista?.book.toc ?? [], 0);
    return lineas;
  }

  /** Foliate da el final de la página. En el límite exacto manda la sección
   * del CFI. La corrección es solo para la vista, no reescribe las notas. */
  paraMapa(nota: Nota): Nota {
    const ancla = nota.ancla;
    if (!ancla || !this.vista || (nota.tipo !== "nota_capitulo" && !this.fracciones.includes(ancla.fraccion))) return nota;
    try {
      const { index } = this.vista.resolveCFI(ancla.cfi);
      const desde = this.fracciones[index];
      const hasta = this.fracciones[index + 1];
      if (!(hasta > desde)) return nota;
      const fraccion = nota.tipo === "nota_capitulo" ? desde :
        Math.max(desde, Math.min(hasta - Number.EPSILON, ancla.fraccion));
      return { ...nota, ancla: { ...ancla, fraccion } };
    } catch {
      return nota;
    }
  }

  // Solo se recorre el EPUB al pedir la espina. Se lee una sección a la vez
  // para no retener sus documentos ni retrasar la apertura del libro.
  caracteresDelLibro() {
    const vista = this.vista;
    if (!vista) return Promise.resolve(0);
    return this.longitud ??= (async () => {
      let total = 0;
      for (const seccion of vista.book.sections) {
        if (this.vista !== vista) break;
        if (seccion.linear === "no") continue;
        try {
          const doc = await seccion.createDocument?.();
          total += doc?.body?.textContent?.length ?? 0;
        } catch {
          // Un recurso ilegible no debe impedir consultar el resto de las notas.
        }
      }
      return total;
    })();
  }

  // El número de página cambia con la letra y el ancho. Para capítulos que no
  // están en pantalla paginamos solo ese capítulo, sin mover el lector ni emitir
  // sus eventos de lectura. Los dos extremos del paginador son páginas de paso.
  async paginasDeCapitulo(desde: number, hasta: number, notas: Nota[], cancelar: AbortSignal) {
    const vista = this.vista;
    const paginas = new Map<string, number>();
    let total = 0;
    if (!vista || vista.renderer.localName !== "foliate-paginator") return { total, paginas };
    const medidor = document.createElement("foliate-paginator") as typeof vista.renderer & {
      open(libro: Pick<VistaFoliate["book"], "dir" | "sections">): void;
      goTo(destino: { index: number }): Promise<void>;
      destroy(): void;
      size: number;
    };
    const { clientWidth, clientHeight } = vista.renderer;
    medidor.style.cssText = `position:fixed;inset:0;visibility:hidden;pointer-events:none;width:${clientWidth}px;height:${clientHeight}px`;
    medidor.setAttribute("flow", "paginated");
    for (const [nombre, valor] of Object.entries(this.disposicion)) medidor.setAttribute(nombre, valor);
    // El lector ya registró las transformaciones de estilos en el EPUB.
    // Pasar solo las secciones evita registrar otra por cada visita.
    medidor.open({ dir: vista.book.dir, sections: vista.book.sections });
    medidor.setStyles?.(this.estilos);
    document.body.append(medidor);
    const fracciones = this.fracciones;
    try {
      for (let index = 0; index < fracciones.length - 1; index++) {
        const inicio = fracciones[index], fin = fracciones[index + 1];
        if (inicio < desde || inicio >= hasta || fin <= inicio) continue;
        if (cancelar.aborted || this.vista !== vista) break;
        await medidor.goTo({ index });
        const doc = medidor.getContents()[0]?.doc;
        if (!doc) continue;
        // Foliate aplica el fondo en el siguiente fotograma. Esperar también
        // evita que intente consultar el documento después de destruirlo.
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        await doc.fonts.ready;
        const cantidad = Math.max(1, (medidor.pages || 3) - 2);
        for (const nota of notas) {
          if (!nota.ancla || nota.ancla.fraccion < inicio || nota.ancla.fraccion >= fin) continue;
          try {
            const destino = vista.resolveCFI(nota.ancla.cfi);
            const rect = destino.anchor?.(doc)?.getClientRects()[0];
            if (rect && medidor.size && destino.index === index && doc.dir !== "rtl") {
              const pagina = Math.floor(rect.left / medidor.size) + 1;
              paginas.set(nota.id, total + Math.max(1, Math.min(cantidad, pagina)));
            }
          } catch {
            // La posición relativa sirve también para anclas antiguas de otra edición.
          }
        }
        total += cantidad;
      }
    } catch {
      // Si la sección no se puede paginar, la ficha y su salto siguen disponibles.
      total = 0;
      paginas.clear();
    } finally {
      try { if (medidor.getContents().length) medidor.destroy(); }
      finally { medidor.remove(); }
    }
    return { total, paginas };
  }

  async *buscar(texto: string): AsyncGenerator<GrupoBusqueda> {
    const vista = this.vista;
    if (!vista) return;
    const turno = this.consulta = Symbol();
    const capitulos = this.capitulos();
    const { actual, pagina } = this.limiteLeido();
    const iterador = vista.search({
      query: texto, matchCase: false, matchDiacritics: false, matchWholeWords: false,
      drawOptions: { color: "var(--apoyo)", width: 1.4 },
    });
    for await (const lote of iterador) {
      if (vista !== this.vista) return;
      if (this.consulta !== turno) {
        // Se pudo terminar de leer una sección tras cerrar la hoja.
        vista.clearSearch();
        return;
      }
      if (lote === "done") return;
      if ("progress" in lote || !lote.subitems.length) continue;
      const { index } = vista.resolveCFI(lote.subitems[0].cfi);
      const desde = this.fracciones[index] ?? 0, hasta = this.fracciones[index + 1] ?? 1;
      yield {
        ...grupoDeSeccion(capitulos, index, desde, lote.label),
        resultados: lote.subitems.map(item => ({
          ...item, adelante: masAdelante(desde, hasta, actual, item.cfi, pagina),
        })),
      };
    }
  }

  // Mientras se pueda «Volver», el límite es el sitio de lectura y no la página
  // consultada: saltar adelante no debe destapar lo que aún no se ha leído.
  private limiteLeido() {
    const partida = this.saltos.primera;
    return { actual: partida?.fraccion ?? this.fraccionActual, pagina: partida ? partida.pagina : this.ubicacionActual() };
  }

  /**
   * Prepara el texto del libro para buscar lo leído en una foto. Va sección a sección y cede el paso
   * entre una y otra, para que la pantalla siga respondiendo.
   */
  prepararTexto() {
    const vista = this.vista;
    if (!vista) return Promise.resolve([]);
    return this.texto ??= (async () => {
      const secciones: SeccionPreparada[] = [];
      let pausa = performance.now();
      for (const seccion of vista.book.sections) {
        if (this.vista !== vista) break;
        let preparada: SeccionPreparada = { letras: "", inicios: [] };
        try {
          const doc = await seccion.createDocument?.();
          if (doc) preparada = prepararSeccion(textoDe(doc).trozos);
        } catch {
          // Una sección ilegible no impide buscar en las demás.
        }
        secciones.push(preparada); // siempre una por sección: el orden es su número
        if (performance.now() - pausa > 24) {
          await new Promise(r => setTimeout(r));
          pausa = performance.now();
        }
      }
      return secciones;
    })();
  }

  /** Los sitios que se parecen a lo leído en una foto, primero los más cercanos a la lectura. */
  async buscarPasaje(leido: string): Promise<PasajeEncontrado[]> {
    const vista = this.vista;
    if (!vista) return [];
    const secciones = await this.prepararTexto();
    if (this.vista !== vista) return [];
    const capitulos = this.capitulos();
    const { actual, pagina } = this.limiteLeido();
    const cercanos = buscarPasaje(secciones, leido).map(hallazgo => {
      const desde = this.fracciones[hallazgo.seccion] ?? 0, hasta = this.fracciones[hallazgo.seccion + 1] ?? 1;
      const fraccion = desde + (hasta - desde) * hallazgo.desde / secciones[hallazgo.seccion].letras.length;
      return { ...hallazgo, inicio: desde, final: hasta, lejos: Math.abs(fraccion - actual) };
    }).sort((a, b) => a.lejos - b.lejos).slice(0, MAXIMO_PASAJES);

    const pasajes: PasajeEncontrado[] = [];
    for (const { seccion, desde, hasta, parecido, inicio, final } of cercanos) {
      const doc = await vista.book.sections[seccion].createDocument!();
      const rango = rangoDe(doc, textoDe(doc), desde, hasta, signosDe(leido));
      if (!rango || this.vista !== vista) continue;
      const cfi = vista.getCFI(seccion, rango);
      const { prefijo, sufijo } = contexto(rango, doc);
      pasajes.push({
        cfi, parecido, capitulo: grupoDeSeccion(capitulos, seccion, inicio, "").titulo,
        adelante: masAdelante(inicio, final, actual, cfi, pagina),
        extracto: { pre: prefijo, match: rango.toString().replace(/\s+/g, " ").replace(/\u00ad/g, ""), post: sufijo },
      });
    }
    return pasajes;
  }

  /**
   * Va a un pasaje y lo deja seleccionado, como si se hubiera hecho con el dedo. La barra de siempre
   * decide si se subraya: aquí no se guarda nada.
   */
  async proponerPasaje(cfi: string) {
    this.limpiarSeleccion();
    await this.saltarAUbicacion(cfi);
    const vista = this.vista;
    const destino = vista?.resolveCFI(cfi);
    const doc = vista?.renderer.getContents().find(c => c.index === destino?.index)?.doc;
    const rango = doc && destino?.anchor?.(doc);
    if (!rango) throw new Error("No se encontró el pasaje en la página.");
    this.propuesta = true;
    doc.defaultView?.focus();
    this.arrastre.seleccionar(rango);
  }

  // Foliate perfila los resultados. El fondo adicional distingue el actual
  // cuando hay varios en una página. Nunca se escribe como subrayado.
  private resaltarResultado(cfi?: string) {
    const vista = this.vista;
    if (!vista) return;
    const destino = cfi ? vista.resolveCFI(cfi) : undefined;
    for (const { doc, index, overlayer } of vista.renderer.getContents()) {
      if (!overlayer) continue;
      const clave = "foliate-search:actual";
      overlayer.remove(clave);
      if (destino?.index === index && destino.anchor) {
        overlayer.add(clave, destino.anchor(doc), cajas => {
          const grupo = Overlayer.highlight(cajas, { color: "var(--acento)" });
          grupo.classList.add("coincidencia-actual");
          return grupo;
        });
      }
    }
  }

  async irAResultado(cfi: string) {
    const turno = this.consulta;
    await this.saltarAUbicacion(cfi);
    if (turno && turno === this.consulta) this.resaltarResultado(cfi);
  }

  limpiarBusqueda() {
    if (!this.consulta) return;
    this.consulta = undefined;
    this.resaltarResultado();
    this.vista?.clearSearch();
  }

  get fraccionActual() {
    return this.ultimaFraccion;
  }

  get lecturaSuspendida() {
    return this.pausaLectura;
  }

  async saltarA(nota: Nota) {
    if (!nota.ancla || !this.vista) return;
    const { cfi } = nota.ancla;
    await this.saltarAUbicacion(nota.tipo === "nota_capitulo" ? this.vista.resolveCFI(cfi).index : cfi);
  }

  // También sirve para la lupa, la espina, el índice y los enlaces del libro.
  saltarAUbicacion(destino: string | number) {
    return this.saltar(vista => vista.goTo(destinoDe(vista, destino)));
  }

  /** Al soltar la regla del pie: un punto cualquiera del libro, de 0 a 1. */
  saltarAFraccion(fraccion: number) {
    return this.saltar(async vista => {
      await vista.goToFraction(fraccionValida(fraccion));
      return true;
    });
  }

  /** El comienzo de un capítulo de la espina, que solo conoce su fracción. */
  saltarACapitulo(fraccion: number) {
    const seccion = this.fracciones.indexOf(fraccion);
    return seccion < 0 ? this.saltarAFraccion(fraccion) : this.saltarAUbicacion(seccion);
  }

  private async saltar(mover: (vista: VistaFoliate) => Promise<unknown>) {
    const vista = this.vista;
    await this.pasando;
    if (!vista || vista !== this.vista) return;
    const partida = this.partidaActual();
    if (!partida) throw new Error("No se pudo recordar la página de partida.");
    const pausaAnterior = this.pausaLectura;
    this.pausaLectura = true;
    try {
      if (!await mover(vista)) throw new Error("No se encontró esa posición en el libro.");
      if (this.vista !== vista) return;
      this.saltos.saltar(partida);
      this.eventos.alCambiarSalto?.(this.saltos.estado);
    } catch (error) {
      if (this.vista === vista) this.pausaLectura = pausaAnterior;
      throw error;
    }
  }

  private partidaActual(): Partida | undefined {
    const pagina = this.paginaActual();
    return pagina ? {
      cfi: pagina.ancla.cfi, pagina: this.ubicacionActual(), fraccion: pagina.ancla.fraccion,
      capitulo: this.vista?.lastLocation?.tocItem?.label,
    } : undefined;
  }

  async volverDelSalto() {
    const partida = this.saltos.ultima;
    if (!partida) return;
    const pausaAnterior = this.pausaLectura;
    // Seguir sin registrar los avisos tardíos de paginación hasta el próximo paso manual.
    this.pausaLectura = true;
    try {
      await this.irAMarcador(partida.cfi);
    } catch (error) {
      this.pausaLectura = pausaAnterior;
      throw error;
    }
    const seLeyoAlli = this.saltos.volver();
    this.eventos.alCambiarSalto?.(this.saltos.estado);
    if (seLeyoAlli) this.eventos.alRecuperarLectura?.(partida);
  }

  /** «Me quedo aquí»: se olvida el camino de vuelta y esta página ya cuenta como lectura. */
  quedarseAqui() {
    if (!this.saltos.ultima) return;
    this.saltos.olvidar();
    this.pausaLectura = false;
    this.eventos.alCambiarSalto?.(null);
    const ubicacion = this.vista?.lastLocation;
    if (ubicacion) this.eventos.alMoverse(ubicacion);
  }

  /** La página por donde va la lectura. Si se está consultando otra, la que se dejó. */
  lugarDeLectura(): { cfi: string; fraccion: number; capitulo?: string } | undefined {
    const pagina = this.paginaActual();
    return this.saltos.primera ?? (pagina ? { ...pagina.ancla, capitulo: pagina.capitulo } : undefined);
  }

  /** Por dónde va la lectura, aunque se esté consultando otra página. */
  get fraccionDeLectura() {
    return this.saltos.primera?.fraccion ?? this.ultimaFraccion;
  }

  private async abrirEnlace(vista: VistaFoliate, enlace: Element, href: string) {
    try {
      const nota = await leerNotaAlPie(vista.book, enlace, href);
      if (vista !== this.vista) return;
      const ir = () => this.saltarAUbicacion(href);
      if (nota && this.eventos.alAbrirNotaAlPie) this.eventos.alAbrirNotaAlPie(nota, ir);
      else await ir();
    } catch (error) {
      console.error("No se pudo seguir el enlace del libro", error);
    }
  }

  /** El CFI sin rango identifica la sección aunque cambie la página o el tamaño de letra. */
  capituloActual() {
    const ubicacion = this.vista?.lastLocation;
    const index = ubicacion?.section?.current;
    if (!this.vista || index === undefined) return null;
    return {
      cfi: this.vista.getCFI(index),
      fraccion: this.fracciones[index] ?? fraccionValida(ubicacion?.fraction),
      etiqueta: ubicacion?.tocItem?.label || `Capítulo ${index + 1}`,
      posicion: index + 1,
      total: this.vista.book.sections.length,
    };
  }

  /** El capítulo de un pasaje, que puede no ser el que se ve. Si el pasaje cruza dos, el del comienzo. */
  capituloDe(cfi: string) {
    if (!this.vista) return null;
    const { index } = this.vista.resolveCFI(cfi);
    const actual = this.capituloActual();
    if (actual?.posicion === index + 1) return actual;
    const fraccion = this.fracciones[index];
    if (fraccion === undefined) return null;
    return {
      cfi: this.vista.getCFI(index), fraccion, etiqueta: grupoDeSeccion(this.capitulos(), index, fraccion, "").titulo,
      posicion: index + 1, total: this.vista.book.sections.length,
    };
  }

  /** Un marcador apunta al inicio del texto visible. El número de página cambia
   * con la letra o al girar el dispositivo, pero ese punto del EPUB sigue ahí. */
  paginaActual(): { ancla: Ancla; capitulo: string } | null {
    const posicion = this.vista?.lastLocation;
    if (!posicion?.cfi) return null;
    // Un espacio de separación puede quedar en la columna anterior. Si el CFI
    // apunta a ese espacio, al volver al marcador foliate retrocede una página.
    const primera = posicion.range && primeraPalabra(posicion.range);
    const cfi = primera && posicion.section && this.vista
      ? this.vista.getCFI(posicion.section.current, primera) : posicion.cfi;
    const capitulo = this.capituloActual()?.etiqueta ?? "Página";
    const texto = posicion.range?.toString().replace(/\s+/g, " ").trim() ?? "";
    const inicio = texto.startsWith(capitulo) ? texto.slice(capitulo.length).trimStart() : texto;
    const cita = inicio.length > 85 ? inicio.slice(0, 85).trimEnd() + "…" : inicio;
    return {
      capitulo,
      ancla: { cfi: collapse(cfi), fraccion: fraccionValida(posicion.fraction), cita, prefijo: "", sufijo: "" },
    };
  }

  ubicacionActual() {
    return this.vista?.lastLocation?.cfi;
  }

  async irAMarcador(cfi: string) {
    const vista = this.vista;
    if (!vista) return;
    if (!await vista.goTo(destinoDe(vista, cfi))) throw new Error("No se encontró la página del marcador.");
  }

  /**
   * La columna de texto que se está leyendo, medida desde el borde de la página. Con dos
   * columnas es la del pasaje, o la primera si no hay pasaje. `pasaje` es su centro.
   */
  columna(cfi?: string): { izquierda: number; derecha: number; pasaje?: number } | undefined {
    const rango = this.vista?.lastLocation?.range;
    const marco = rango?.startContainer.ownerDocument?.defaultView?.frameElement;
    if (!rango || !marco) return;
    const ancho = this.contenedor.clientWidth;
    const origen = marco.getBoundingClientRect().left - this.contenedor.getBoundingClientRect().left;
    const cajas = (r: Range) => Array.from(r.getClientRects(), c => ({ izquierda: c.left + origen, derecha: c.right + origen }))
      .filter(c => c.derecha - c.izquierda > 1 && c.derecha > 0 && c.izquierda < ancho);
    let lineas = cajas(rango);
    if (!lineas.length) return;
    let pasaje: number | undefined;
    if (cfi) {
      try {
        const destino = this.vista!.resolveCFI(cfi);
        const doc = this.vista!.renderer.getContents().find(c => c.index === destino.index)?.doc;
        const [primera] = doc && destino.anchor ? cajas(destino.anchor(doc)) : [];
        if (primera) pasaje = (primera.izquierda + primera.derecha) / 2;
      } catch {
        // Un marcador o un capítulo no señalan un pasaje: vale la primera columna.
      }
    }
    // Hay dos columnas cuando ninguna línea cruza el centro de la página.
    const centro = ancho / 2;
    if (!lineas.some(c => c.izquierda < centro - 1 && c.derecha > centro + 1)) {
      const enPrimera = (pasaje ?? 0) < centro;
      const mitad = lineas.filter(c => enPrimera ? c.derecha <= centro + 1 : c.izquierda >= centro - 1);
      if (mitad.length) lineas = mitad;
    }
    return {
      izquierda: Math.min(...lineas.map(c => c.izquierda)),
      derecha: Math.max(...lineas.map(c => c.derecha)),
      pasaje,
    };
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
    this.terminarPropuesta();
    this.docSeleccion?.getSelection()?.removeAllRanges();
    this.docSeleccion = null;
    this.eventos.alSeleccionar?.(null);
  }

  private terminarPropuesta() {
    this.propuesta = false;
    this.tiradores.ocultar();
  }

  get haySeleccion() {
    return !!this.docSeleccion;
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
        // Un pasaje propuesto puede llegar ya más allá de la página nueva: avanzar no lo recorta.
        if (inicio.compareBoundaryPoints(Range.END_TO_END, rango) > 0) rango.setEnd(inicio.endContainer, inicio.endOffset);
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

  /** El libro llega hasta los bordes. El extremo que se mueve es el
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

  /** Cambia la disposición de la página (márgenes, columnas…) sin cerrar el libro. */
  ponerDisposicion(atributos: Record<string, string>) {
    this.disposicion = atributos;
    if (!this.vista) return;
    const { renderer } = this.vista;
    for (const [nombre, valor] of Object.entries(atributos)) {
      if (renderer.getAttribute(nombre) !== valor) renderer.setAttribute(nombre, valor);
    }
  }

  /** Cambia los estilos del libro (por ejemplo, al pasar de claro a oscuro) sin cerrarlo. */
  ponerEstilos(css: string) {
    this.estilos = css;
    this.vista?.renderer.setStyles?.(css);
  }

  // Foliate bloquea la navegación otros 100 ms después de dibujar la página.
  // Respetamos el orden de los toques rápidos, incluso al volver enseguida.
  private pasar(accion: "prev" | "next" | "goLeft" | "goRight") {
    const vista = this.vista;
    if (!vista) return;
    this.pasando = this.pasando.then(async () => {
      if (vista !== this.vista || this.docSeleccion) return;
      this.girando = true;
      this.eventos.alEmpezarPagina?.();
      await vista[accion]();
    }).catch(error => console.error("No se pudo pasar de página", error))
      .finally(() => { if (vista === this.vista) this.girando = false; });
    return this.pasando;
  }

  anterior() {
    return this.pasar("goLeft");
  }

  siguiente() {
    return this.pasar("goRight");
  }

  private girarRueda(ev: WheelEvent) {
    // Con Ctrl la rueda es zoom; con un panel abierto la página espera.
    if (ev.ctrlKey || this.docSeleccion || this.eventos.hayPanel?.()) return;
    // Algunos ratones cuentan en líneas y no en píxeles.
    const delta = (ev.deltaY || ev.deltaX) * (ev.deltaMode === 1 ? 33 : 1);
    const sentido = this.rueda.mover(delta, ev.timeStamp);
    if (sentido) void this.pasar(sentido > 0 ? "next" : "prev");
  }

  teclado(ev: KeyboardEvent) {
    if (ev.defaultPrevented || ev.isComposing || ev.altKey || ev.metaKey) return;
    if (ev.ctrlKey) {
      if (ev.key.toLowerCase() === "f" && !ev.shiftKey && this.vista) {
        ev.preventDefault();
        if (!ev.repeat) this.eventos.alPedirBusqueda?.();
      }
      return;
    }
    if (ev.key === "Escape") {
      if (this.eventos.alPulsarEscape?.()) ev.preventDefault();
      else if (this.docSeleccion) this.limpiarSeleccion();
      return;
    }
    // Un campo del iframe pertenece a otra ventana y no cumple instanceof HTMLInputElement.
    const destino = ev.target as HTMLElement | null;
    if (destino?.isContentEditable || destino?.closest?.("textarea, input, select, [role=textbox]")) return;
    if (ev.key.toLowerCase() === "n") {
      if (!ev.repeat && !this.docSeleccion) this.eventos.alPedirNotas?.();
      return;
    }
    if (ev.shiftKey || ev.repeat || (ev.key === " " && destino?.closest?.("button, a"))) return;
    if (this.docSeleccion) {
      if (ev.key === "PageDown") {
        ev.preventDefault();
        void this.continuarSeleccion();
      }
      return;
    }
    if (ev.key === "ArrowLeft") void this.anterior();
    else if (ev.key === "ArrowRight") void this.siguiente();
    else if (ev.key === "PageUp") void this.pasar("prev");
    else if (ev.key === "PageDown" || ev.key === " ") void this.pasar("next");
    else return;
    ev.preventDefault();
  }

  private tocar(vista: VistaFoliate, x: number) {
    if (!vista.isConnected) return;
    const rect = this.contenedor.getBoundingClientRect();
    // El iframe puede medir muchas páginas. Solo cuenta el tercio visible en la pantalla.
    // Los lados quedan libres para tocar texto. Foliate se encarga del deslizamiento.
    if (esToqueCentral(x - rect.left, rect.width)) this.eventos.alTocarCentro?.();
    else this.eventos.alTocarLado?.();
  }

  private escucharToques(doc: Document, vista: VistaFoliate) {
    let inicio: PointerEvent | undefined;
    let ignorar = false;
    doc.addEventListener("pointerdown", ev => {
      inicio = ev;
      // El navegador puede colapsar la selección antes del click que la cancela.
      ignorar = !ev.isPrimary || !doc.getSelection()?.isCollapsed || !!this.docSeleccion;
    });
    doc.addEventListener("pointermove", ev => {
      if (inicio && Math.hypot(ev.screenX - inicio.screenX, ev.screenY - inicio.screenY) >= TOLERANCIA) ignorar = true;
    });
    doc.addEventListener("pointercancel", () => { inicio = undefined; ignorar = true; });
    doc.addEventListener("pointerup", ev => {
      if (inicio && ev.timeStamp - inicio.timeStamp >= PULSACION_MS) ignorar = true;
      inicio = undefined;
    });

    doc.addEventListener("click", ev => {
      if (!vista.isConnected || ev.button !== 0 || ignorar) return;
      // Foliate registra el enlace antes que el subrayado. En captura podemos dar
      // prioridad a la marca incluso si se subrayó el texto de un enlace.
      if (this.marcas.size) {
        const capa = vista.renderer.getContents().find(c => c.doc === doc)?.overlayer;
        const cfi = capa?.hitTest(ev)[0];
        if (cfi && this.marcas.has(cfi)) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          this.eventos.alTocarMarca?.(cfi);
          return;
        }
      }
      if ((ev.target as Element).closest("a[href], button, input, textarea, select, [contenteditable]")) return;
      if (this.docSeleccion || !doc.getSelection()?.isCollapsed || ev.defaultPrevented) return;
      const marco = doc.defaultView?.frameElement;
      if (marco) this.tocar(vista, ev.clientX + marco.getBoundingClientRect().left);
    }, true);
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
        this.terminarPropuesta();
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
    if (this.propuesta) this.tiradores.mostrar(rango);
    // Leer el contexto recorre el capítulo. No lo hacemos en cada movimiento del dedo.
    this.eventos.alSeleccionar?.(() => {
      const ultimo = anclar(vista, index, rango, fraccion, cita);
      if (!tramos.length) return ultimo;
      return {
        ...tramos[0],
        continuaciones: [...tramos.slice(1), ultimo].map((t) => t.cfi),
        cita: [...tramos, ultimo].map((t) => t.cita).join("\n\n"),
        sufijo: ultimo.sufijo,
        fraccionFin: ultimo.fraccionFin,
      };
    });
  }

  cerrar() {
    clearTimeout(this.esperaSeleccion);
    this.arrastre.cancelar();
    this.tramos = [];
    this.terminarPropuesta();
    this.limpiarBusqueda();
    this.vista?.close();
    // Durante open o init el elemento ya está montado, pero aún no es this.vista.
    this.contenedor.replaceChildren();
    this.vista = null;
    this.fracciones = [];
    this.longitud = undefined;
    this.texto = undefined;
    this.pausaLectura = false;
    this.saltos.olvidar();
    this.eventos.alCambiarSalto?.(null);
    this.pasando = Promise.resolve();
    this.girando = false;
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
    fraccionFin: fraccionValida(vista.lastLocation?.fraction ?? fraccion),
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
  punto.addEventListener("click", ev => {
    ev.stopPropagation();
    abrir();
  });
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

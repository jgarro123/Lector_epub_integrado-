// Envoltorio del motor de lectura foliate-js.
// foliate-js define el elemento <foliate-view>, que sabe abrir un EPUB y paginarlo.
import "foliate-js/view.js";

// foliate-js está escrito en JavaScript y no trae "tipos" de TypeScript.
// Aquí describimos solo la parte que usamos, para que TypeScript nos ayude a no equivocarnos.
export interface Ubicacion {
  fraction?: number; // avance en el libro, de 0 a 1
  cfi?: string; // posición exacta en formato estándar EPUB (CFI)
  tocItem?: { label?: string }; // capítulo actual según el índice
}

interface VistaFoliate extends HTMLElement {
  open(libro: Blob): Promise<void>;
  init(opciones: { lastLocation?: string; showTextStart?: boolean }): Promise<void>;
  close(): void;
  goLeft(): Promise<void>;
  goRight(): Promise<void>;
  book: { metadata?: { title?: string | Record<string, string> } };
  renderer: HTMLElement & { setStyles?(css: string): void };
}

export class Lector {
  private vista: VistaFoliate | null = null;
  // CSS que tiñe el interior del libro con el tema (lo da tema-libro.ts a través de main.ts).
  private estilos = "";

  constructor(
    private contenedor: HTMLElement,
    private alMoverse: (ubicacion: Ubicacion) => void,
  ) {}

  /** Abre un libro y, si se indica, salta a la última posición guardada. Devuelve el título. */
  async abrir(archivo: Blob, posicion?: string): Promise<string> {
    this.cerrar();

    const vista = document.createElement("foliate-view") as VistaFoliate;
    this.contenedor.replaceChildren(vista);
    vista.addEventListener("relocate", (e) => this.alMoverse((e as CustomEvent<Ubicacion>).detail));
    // Cada capítulo se carga en su propio documento: le enseñamos a responder a las flechas del teclado.
    vista.addEventListener("load", (e) => {
      const doc = (e as CustomEvent<{ doc: Document }>).detail.doc;
      doc.addEventListener("keydown", (ev) => this.teclado(ev));
    });

    await vista.open(archivo);
    vista.renderer.setAttribute("flow", "paginated");
    vista.renderer.setAttribute("margin", "40px");
    vista.renderer.setAttribute("gap", "6%");
    vista.renderer.setAttribute("max-inline-size", "720px");
    vista.renderer.setStyles?.(this.estilos);
    await vista.init({ lastLocation: posicion, showTextStart: !posicion });

    this.vista = vista;
    return tituloDe(vista);
  }

  /** Cambia los estilos del libro (por ejemplo, al pasar de claro a oscuro) sin cerrarlo. */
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
    if (ev.key === "ArrowLeft" || ev.key === "PageUp") this.anterior();
    if (ev.key === "ArrowRight" || ev.key === "PageDown" || ev.key === " ") this.siguiente();
  }

  private cerrar() {
    this.vista?.close();
    this.vista?.remove();
    this.vista = null;
  }
}

// El título puede venir como texto o como un objeto con un título por idioma.
function tituloDe(vista: VistaFoliate): string {
  const t = vista.book.metadata?.title;
  if (!t) return "Sin título";
  if (typeof t === "string") return t;
  return Object.values(t)[0] ?? "Sin título";
}

// Un marcador pertenece a las notas del libro. Nunca se dibuja encima del texto.
import { collapse, compare } from "foliate-js/epubcfi.js";
import { estaVacia, type Nota } from "./core/notas";

const $ = (id: string) => document.getElementById(id)!;

/** El final de una página suele ser el comienzo de la siguiente. Si cambia la
 * letra basta con que el lugar guardado quede dentro del nuevo texto visible. */
export function marcadorEnPagina(marcadores: Iterable<Nota>, pagina: string) {
  const inicio = collapse(pagina);
  const fin = collapse(pagina, true);
  for (const nota of marcadores) {
    const punto = nota.ancla?.cfi;
    if (punto && (punto === inicio || (compare(punto, inicio) >= 0 && compare(punto, fin) < 0))) return nota;
  }
}

export function ubicacionMarcador(nota: Nota) {
  const porcentaje = Math.round((nota.ancla?.fraccion ?? 0) * 100);
  return `${nota.capitulo ?? "Página"} · ${porcentaje} %`;
}

export class Marcadores {
  private porId = new Map<string, Nota>();
  private pagina?: string;
  private aviso = $("btn-anotar-marcador");
  private espera?: ReturnType<typeof setTimeout>;
  private actual?: Nota;

  constructor(editar: (nota: Nota) => void, private conTinta: (nota: Nota) => boolean) {
    this.aviso.onclick = () => {
      if (this.actual) editar(this.actual);
    };
  }

  cargar(notas: Nota[]) {
    this.porId.clear();
    for (const n of notas) if (n.tipo === "marcador" && n.ancla) this.porId.set(n.id, n);
  }

  actualizarPagina(cfi?: string) {
    if (cfi !== this.pagina) this.ocultarAviso();
    this.pagina = cfi;
    this.actual = cfi && this.porId.size ? marcadorEnPagina(this.porId.values(), cfi) : undefined;
    const esquina = $("esquina-pagina") as HTMLButtonElement;
    esquina.disabled = !cfi;
    esquina.toggleAttribute("data-doblada", !!this.actual);
    esquina.setAttribute("aria-pressed", String(!!this.actual));
    // La esquina anuncia lo que hará el toque: nunca borra un marcador que tenga algo escrito.
    esquina.title = !this.actual ? "Marcar página" :
      estaVacia(this.actual, this.conTinta(this.actual)) ? "Quitar marcador" : "Ver la nota del marcador";
    esquina.setAttribute("aria-label", esquina.title);
  }

  get deEstaPagina() {
    return this.actual;
  }

  /** ¿Este marcador, aunque esté borrado, corresponde a la página que se ve? */
  esDeEstaPagina(nota: Nota) {
    return !!this.pagina && !!marcadorEnPagina([nota], this.pagina);
  }

  recordar(nota: Nota, avisar = false) {
    this.porId.set(nota.id, nota);
    this.actualizarPagina(this.pagina);
    if (avisar && this.actual?.id === nota.id) {
      this.aviso.hidden = false;
      clearTimeout(this.espera);
      this.espera = setTimeout(() => this.ocultarAviso(), 5000);
    }
  }

  quitar(id: string) {
    this.porId.delete(id);
    this.actualizarPagina(this.pagina);
  }

  private ocultarAviso() {
    clearTimeout(this.espera);
    this.aviso.hidden = true;
  }

  cerrar() {
    this.ocultarAviso();
  }
}

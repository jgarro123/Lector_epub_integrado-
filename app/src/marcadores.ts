// Un marcador pertenece a las notas del libro. Nunca se dibuja encima del texto.
import { collapse, compare } from "foliate-js/epubcfi.js";
import type { Nota } from "./core/notas";
import { markdownAHtml } from "./markdown";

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
  private hoja = $("hoja-marcadores");
  private actual?: Nota;

  constructor(private editar: (nota: Nota) => void, private ir: (cfi: string) => void) {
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
    const boton = $("btn-marcar-pagina") as HTMLButtonElement;
    boton.disabled = !cfi;
    ($("btn-marcadores") as HTMLButtonElement).disabled = !cfi;
    boton.querySelector("span")!.textContent = this.actual ? "Editar marcador" : "Marcar esta página";
    const notas = $("btn-notas");
    notas.classList.toggle("pagina-marcada", !!this.actual);
    if (this.actual) notas.setAttribute("aria-description", "Esta página tiene un marcador");
    else notas.removeAttribute("aria-description");
  }

  get deEstaPagina() {
    return this.actual;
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
    this.hoja.hidden = true;
  }

  abrirLista() {
    const lista = $("lista-marcadores");
    lista.replaceChildren();
    $("marcadores-vacio").hidden = this.porId.size > 0;
    // El porcentaje puede repetirse. El CFI permite ordenar incluso esos empates.
    const ordenados = [...this.porId.values()].sort((a, b) => compare(a.ancla!.cfi, b.ancla!.cfi));
    for (const nota of ordenados) {
      const fila = document.createElement("li");
      const destino = document.createElement("button");
      destino.className = "ir-marcador";
      const lugar = document.createElement("span");
      lugar.textContent = ubicacionMarcador(nota);
      const detalle = document.createElement("span");
      if (nota.contenido) detalle.innerHTML = markdownAHtml(nota.contenido);
      else detalle.textContent = nota.ancla!.cita;
      destino.append(lugar, detalle);
      destino.onclick = () => this.ir(nota.ancla!.cfi);
      const editar = document.createElement("button");
      editar.textContent = nota.contenido ? "Editar" : "Añadir nota";
      editar.onclick = () => this.editar(nota);
      fila.append(destino, editar);
      lista.append(fila);
    }
    this.hoja.hidden = false;
    lista.scrollTop = 0;
    $("btn-cerrar-marcadores").focus({ preventScroll: true });
  }
}

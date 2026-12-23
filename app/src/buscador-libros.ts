// La caja para encontrar un libro: buscar, filtrar y ordenar. Guarda lo que se ha pedido y avisa
// cuando cambia; las reglas están en core/biblioteca.ts y las tarjetas en pantalla-biblioteca.ts.
import { filtrarLibros, ordenarLibros, ORDENES, type Filtro, type LibroConProgreso, type Orden } from "./core/biblioteca";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const CLAVE_ORDEN = "mi-lector.orden-libros"; // el orden se recuerda en este dispositivo
// Con pocos libros se ven todos de un vistazo: la búsqueda se queda detrás de una lupa.
const MUCHOS = 6;

export class BuscadorLibros {
  private caja = $("herramientas-libros");
  private lupa = $<HTMLButtonElement>("btn-buscar-libros");
  private fila = $("fila-buscar-libros");
  private campo = $<HTMLInputElement>("buscar-libros");
  private filtrar = $<HTMLButtonElement>("btn-filtrar-libros");
  private panel = $("panel-filtros-libros");
  private filtros = $("filtros-libros");
  private ordenes = $("orden-libros");
  private filtro: Filtro = "todos";
  private autor = "";
  private orden: Orden;
  private abierta = false; // se tocó la lupa
  private cuantos = 0;

  constructor(private alCambiar: () => void) {
    const guardado = localStorage.getItem(CLAVE_ORDEN) as Orden;
    this.orden = ORDENES.includes(guardado) ? guardado : "lectura";
    this.campo.oninput = () => this.cambiar();
    this.lupa.onclick = () => {
      this.abierta = !this.abierta;
      // Cerrar la caja es dejar de buscar: no puede quedar un filtro puesto que no se ve.
      if (!this.abierta) this.olvidar();
      this.cambiar();
      if (this.abierta) this.campo.focus();
    };
    this.filtrar.onclick = () => {
      this.panel.hidden = !this.panel.hidden;
      this.pintar();
    };
    this.filtros.onclick = ev => {
      const boton = (ev.target as Element).closest<HTMLElement>("[data-filtro]");
      if (!boton) return;
      this.filtro = boton.dataset.filtro as Filtro;
      this.cambiar();
    };
    this.ordenes.onclick = ev => {
      const boton = (ev.target as Element).closest<HTMLElement>("[data-orden]");
      if (!boton) return;
      this.orden = boton.dataset.orden as Orden;
      localStorage.setItem(CLAVE_ORDEN, this.orden);
      this.cambiar();
    };
    $("filtro-estado").onclick = () => { this.filtro = "todos"; this.cambiar(); };
    $("filtro-autor").onclick = () => { this.autor = ""; this.cambiar(); };
    $("btn-ver-todos").onclick = () => this.verTodos();
  }

  /** Los libros que se piden, en su orden. */
  aplicar(libros: readonly LibroConProgreso[]): LibroConProgreso[] {
    this.cuantos = libros.length;
    this.pintar();
    return filtrarLibros(ordenarLibros(libros, this.orden), { texto: this.campo.value, filtro: this.filtro, autor: this.autor });
  }

  /** La estantería de siempre: todos, con el que se está leyendo destacado arriba. */
  get deSiempre() {
    return !this.buscando && this.orden === "lectura";
  }

  private get buscando() {
    return !!this.campo.value.trim() || this.filtro !== "todos" || !!this.autor;
  }

  verAutor(nombre: string) {
    this.olvidar();
    this.autor = nombre;
    this.cambiar();
  }

  /** También al añadir un libro: que no se quede escondido tras un filtro. */
  verTodos() {
    this.olvidar();
    this.cambiar();
  }

  private olvidar() {
    this.campo.value = "";
    this.filtro = "todos";
    this.autor = "";
    this.panel.hidden = true;
  }

  private cambiar() {
    this.pintar();
    this.alCambiar();
  }

  private pintar() {
    const pocos = this.cuantos < MUCHOS;
    const abierta = !pocos || this.abierta || this.buscando;
    // Con un solo libro no hay nada que buscar.
    this.caja.hidden = this.cuantos < 2 && !this.buscando;
    this.caja.toggleAttribute("data-plegada", !abierta);
    this.fila.hidden = !abierta;
    if (!abierta) this.panel.hidden = true;
    this.lupa.hidden = !pocos;
    this.abierta = abierta && pocos;
    this.lupa.setAttribute("aria-expanded", String(abierta));
    this.lupa.setAttribute("aria-label", abierta ? "Cerrar la búsqueda" : "Buscar y ordenar los libros");
    this.filtrar.setAttribute("aria-expanded", String(!this.panel.hidden));
    // Un orden distinto también cuenta: explica por qué la lista no se ve como siempre.
    this.filtrar.classList.toggle("con-filtros", this.filtro !== "todos" || this.orden !== "lectura");
    let nombreFiltro = "";
    for (const b of this.filtros.querySelectorAll<HTMLElement>("[data-filtro]")) {
      const puesto = b.dataset.filtro === this.filtro;
      b.setAttribute("aria-pressed", String(puesto));
      if (puesto) nombreFiltro = b.textContent!;
    }
    for (const b of this.ordenes.querySelectorAll<HTMLElement>("[data-orden]")) {
      b.setAttribute("aria-pressed", String(b.dataset.orden === this.orden));
    }
    this.etiqueta("filtro-estado", this.filtro === "todos" ? "" : nombreFiltro);
    this.etiqueta("filtro-autor", this.autor);
  }

  private etiqueta(id: string, texto: string) {
    const boton = $(id);
    boton.hidden = !texto;
    boton.textContent = texto;
    boton.setAttribute("aria-label", `Quitar el filtro «${texto}»`);
  }
}

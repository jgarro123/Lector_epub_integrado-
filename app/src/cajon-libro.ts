import { construirMapa, filtrarMapa, marcasDeRegla, ordenarPorFecha,
  type CapituloLibro, type EntradaMapa, type Mapa, type MarcaMapa, type TipoFiltro } from "./core/mapa";
import type { Nota } from "./core/notas";
import { Espina } from "./espina";
import type { Lector } from "./lector";
import { abrirHoja } from "./hojas";

const $ = (id: string) => document.getElementById(id)!;
const nombres = {
  subrayado: "Subrayado", nota_margen: "Al margen", nota_capitulo: "Nota de capítulo",
  marcador: "Marcador", nota_libro: "Cuaderno",
};

function trazo(clase: string, fraccion: number) {
  const el = document.createElement("span");
  el.className = clase;
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--fraccion", String(fraccion));
  return el;
}

export class CajonLibro {
  private hoja = $("hoja-cajon-libro");
  private regla = $("regla-lectura");
  private actual = trazo("regla-actual", 0);
  private buscar = $("buscar-cajon") as HTMLInputElement;
  private lista = $("lista-cajon");
  private notas = new Map<string, Nota>();
  private capitulos: CapituloLibro[] = [];
  private mapa: Mapa = construirMapa([], []);
  private titulo = "";
  private porFecha = false;
  private origen?: HTMLElement;
  private scrollTop = 0; // dónde estaba la lista al cerrarse

  private espina: Espina;

  constructor(abrir: (origen: HTMLElement) => void, elegir: (id: string) => void,
    lector: Lector, cuaderno: () => void, irACapitulo: (fraccion: number) => void) {
    this.espina = new Espina(lector, elegir, cuaderno, irACapitulo);
    $("btn-espina").onclick = () => this.espina.abrir(this.titulo, this.mapa, this.notas);
    const boton = $("btn-notas");
    boton.onclick = () => abrir(boton);
    for (let i = 1; i < 10; i++) this.regla.append(trazo("regla-decena", i / 10));
    this.regla.append(this.actual);
    this.buscar.oninput = () => this.pintarLista();
    $("filtros-cajon").onclick = ev => {
      const filtro = (ev.target as Element).closest("button");
      if (!filtro) return;
      filtro.setAttribute("aria-pressed", String(filtro.getAttribute("aria-pressed") !== "true"));
      this.pintarLista();
    };
    $("orden-cajon").onclick = ev => {
      const boton = (ev.target as Element).closest("button");
      if (!boton) return;
      this.ordenar(boton.dataset.orden === "fecha");
      this.pintarLista();
    };
    this.lista.onclick = ev => {
      const fila = (ev.target as Element).closest<HTMLElement>(".marca-cajon");
      if (fila?.dataset.notaId) elegir(fila.dataset.notaId);
    };
  }

  get visible() {
    return !this.hoja.hidden;
  }

  preparar(titulo: string, capitulos: CapituloLibro[], notas: Nota[]) {
    this.titulo = titulo;
    this.capitulos = capitulos;
    this.notas = new Map(notas.map(n => [n.id, n]));
    this.reconstruir();
  }

  cambiar(nota: Nota) {
    if (nota.borrado) this.notas.delete(nota.id);
    else this.notas.set(nota.id, nota);
    this.reconstruir();
  }

  todas() {
    return [...this.notas.values()];
  }

  obtener(id: string) {
    return this.notas.get(id);
  }

  // Un relocate solo mueve el cursor. Las demás rayas cambian con las notas.
  ubicar(fraccion: number) {
    this.actual.style.setProperty("--fraccion", String(fraccion));
  }

  private reconstruir() {
    this.mapa = construirMapa([...this.notas.values()], this.capitulos);
    const marcas = marcasDeRegla(this.mapa);
    this.regla.querySelectorAll(".regla-marca").forEach(el => el.remove());
    const grupo = document.createDocumentFragment();
    for (const m of marcas) {
      const el = trazo("regla-marca", m.fraccion);
      el.dataset.tipo = m.tipo;
      el.dataset.conNota = String(m.tieneNota);
      el.style.setProperty("--color", m.color ?? "var(--acento)");
      grupo.append(el);
    }
    this.regla.insertBefore(grupo, this.actual);
    if (this.visible) {
      this.pintar();
      this.espina.actualizar(this.mapa, this.notas);
    }
  }

  abrir(origen: HTMLElement) {
    this.origen = origen;
    this.buscar.value = "";
    this.ordenar(false);
    this.hoja.querySelectorAll(".filtro-tipo, .filtro-color").forEach(b => b.setAttribute("aria-pressed", "false"));
    this.pintar();
    abrirHoja(this.hoja);
    this.hoja.scrollTop = 0;
    $("btn-notas").setAttribute("aria-expanded", "true");
    $("btn-cerrar-cajon-libro").focus({ preventScroll: true });
  }

  /** Al cerrar una nota abierta desde aquí se regresa a la misma vista: filtro, orden y posición. */
  reabrir() {
    const { scrollTop } = this;
    this.pintar();
    abrirHoja(this.hoja);
    this.hoja.scrollTop = scrollTop;
    $("btn-notas").setAttribute("aria-expanded", "true");
    $("btn-cerrar-cajon-libro").focus({ preventScroll: true });
  }

  /** Atrás dentro de la espina: la ficha, el capítulo y por último la espina misma. */
  retrocederEspina() {
    return this.espina.retroceder();
  }

  alCerrar() {
    if (!this.visible) return;
    this.scrollTop = this.hoja.scrollTop;
    $("btn-notas").setAttribute("aria-expanded", "false");
    this.espina.cerrar();
    this.origen?.focus({ preventScroll: true });
    this.lista.replaceChildren();
  }

  private ordenar(fecha: boolean) {
    this.porFecha = fecha;
    $("orden-cajon").querySelectorAll("button").forEach(b =>
      b.setAttribute("aria-pressed", String((b.dataset.orden === "fecha") === fecha)));
  }

  private activos(selector: string) {
    return Array.from(this.hoja.querySelectorAll<HTMLButtonElement>(selector + '[aria-pressed="true"]'));
  }

  private pintar() {
    const marcas = marcasDeRegla(this.mapa);
    const total = marcas.length + this.mapa.cuaderno.length;
    $("titulo-cajon-libro").textContent = this.titulo + " (" + total + ")";
    $("cajon-vacio").hidden = total > 0;
    const colores = new Set(marcas.flatMap(m => m.color ? [m.color.toLowerCase()] : []));
    const activos = this.activos(".filtro-color").map(b => b.dataset.color);
    $("colores-cajon").replaceChildren(...Array.from(colores, color => {
      const b = document.createElement("button");
      b.className = "filtro-color";
      b.dataset.color = color;
      b.style.setProperty("--color", color);
      b.setAttribute("aria-pressed", String(activos.includes(color)));
      b.setAttribute("aria-label", "Filtrar por color " + color);
      return b;
    }));
    this.pintarLista();
  }

  private pintarLista() {
    const visibles = filtrarMapa(this.mapa, {
      texto: this.buscar.value,
      tipos: this.activos(".filtro-tipo").map(b => b.dataset.tipo as TipoFiltro),
      colores: this.activos(".filtro-color").map(b => b.dataset.color!),
    });
    this.lista.replaceChildren();
    if (this.porFecha) {
      const filas = ordenarPorFecha(visibles);
      if (filas.length) {
        const ol = document.createElement("ol");
        ol.append(...filas.map(m => ficha(m, m.capitulo)));
        this.lista.append(ol);
      }
    } else {
      for (const [i, c] of visibles.capitulos.entries()) this.grupo(String(i), c.etiqueta, c.marcas);
      this.grupo("cuaderno", "Cuaderno", visibles.cuaderno);
    }
    $("cajon-sin-resultados").hidden = !$("cajon-vacio").hidden || !!this.lista.childElementCount;
  }

  private grupo(id: string, titulo: string, marcas: (MarcaMapa | EntradaMapa)[]) {
    if (!marcas.length) return;
    const grupo = document.createElement("section");
    grupo.className = "capitulo-cajon";
    grupo.dataset.capitulo = id;
    const h3 = document.createElement("h3");
    h3.textContent = titulo || "Sin capítulo";
    const ol = document.createElement("ol");
    ol.append(...marcas.map(m => ficha(m)));
    grupo.append(h3, ol);
    this.lista.append(grupo);
  }
}

function ficha(m: MarcaMapa | EntradaMapa, capitulo?: string) {
  const fila = document.createElement("li");
  fila.className = "marca-cajon";
  fila.dataset.notaId = m.notaId;
  fila.dataset.tipo = m.tipo;
  fila.dataset.conNota = String(m.tieneNota);
  const boton = document.createElement("button");
  boton.className = "ficha-cajon";
  if (m.tipo !== "nota_libro" && m.color) boton.style.setProperty("--color", m.color);
  const tipo = document.createElement("small");
  tipo.textContent = nombres[m.tipo];
  if (capitulo !== undefined) {
    const fecha = document.createElement("time");
    fecha.dateTime = m.creadoEn;
    fecha.textContent = new Date(m.creadoEn).toLocaleDateString("es-CO");
    if (m.tipo !== "nota_libro") tipo.append(" · " + (capitulo || "Sin capítulo"));
    tipo.append(" · ", fecha);
  }
  boton.append(tipo);
  if (m.cita) {
    const cita = document.createElement("span");
    cita.className = "ficha-cita";
    cita.textContent = m.cita;
    boton.append(cita);
  }
  if (m.extracto) {
    const contenido = document.createElement("span");
    contenido.className = "ficha-extracto";
    contenido.textContent = m.extracto;
    boton.append(contenido);
  }
  fila.append(boton);
  return fila;
}

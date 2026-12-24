import { construirMapa, filtrarMapa, marcasDeRegla, ordenarPorFecha,
  type CapituloLibro, type EntradaMapa, type Mapa, type MarcaMapa, type TipoFiltro } from "./core/mapa";
import type { Destino } from "./core/cuadernos";
import type { Nota } from "./core/notas";
import { Espina, type SalidaEspina } from "./espina";
import type { Lector } from "./lector";
import type { FuenteEscrita } from "./letra-a-mano";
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
  // Dónde va el lector (de 0 a 1): el cajón se abre en ese capítulo.
  private fraccionActual = 0;
  // Lo que el cajón recuerda mientras sigas en el mismo libro (propuesta 8 de experiencia):
  // la búsqueda, los filtros y el orden viven en sus controles; aquí, el lugar de la lista.
  private libroRecordado = "";
  private posicion?: number;
  private filtrar = $("btn-filtrar-cajon");
  private panelFiltros = $("filtros-cajon");

  private espina: Espina;

  constructor(abrir: (origen: HTMLElement) => void, elegir: (id: string, destino?: Destino) => void,
    lector: Lector, cuaderno: () => void, irACapitulo: (fraccion: number) => void,
    private escritas: FuenteEscrita) {
    this.espina = new Espina(lector, elegir, cuaderno, irACapitulo, escritas);
    $("btn-espina").onclick = () => this.espina.abrir(this.titulo, this.mapa, this.notas);
    const boton = $("btn-notas");
    boton.onclick = () => abrir(boton);
    for (let i = 1; i < 10; i++) this.regla.append(trazo("regla-decena", i / 10));
    this.regla.append(this.actual);
    this.buscar.oninput = () => this.pintarLista();
    this.filtrar.onclick = () => this.mostrarFiltros(this.panelFiltros.hidden !== false);
    $("filtros-activos-cajon").onclick = ev => {
      const etiqueta = (ev.target as Element).closest<HTMLElement>("[data-quitar]");
      if (!etiqueta) return;
      this.hoja.querySelector(etiqueta.dataset.quitar!)?.setAttribute("aria-pressed", "false");
      this.pintarLista();
    };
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
    // Al llegar otro libro se olvida lo de antes. Con el título vacío (al salir del libro) no:
    // volver al mismo libro conserva la búsqueda y los filtros.
    if (titulo && titulo !== this.libroRecordado) {
      this.olvidar();
      this.libroRecordado = titulo;
    }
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
    this.fraccionActual = fraccion;
    this.actual.style.setProperty("--fraccion", String(fraccion));
  }

  /** También la llama PantallaNotas cuando llega tinta nueva de Las notas. */
  reconstruir() {
    this.mapa = construirMapa([...this.notas.values()], this.capitulos, undefined, n => this.escritas.conTinta(n));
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
    if (this.visible) this.pintar();
    this.espina.actualizar(this.mapa, this.notas); // si está abierta
  }

  abrir(origen: HTMLElement) {
    this.origen = origen;
    this.mostrarFiltros(false);
    this.pintar();
    abrirHoja(this.hoja);
    // La primera vez, en el capítulo donde vas; después, donde lo dejaste.
    if (this.posicion === undefined) this.irACapituloActual();
    else this.hoja.scrollTop = this.posicion;
    $("btn-notas").setAttribute("aria-expanded", "true");
    $("btn-cerrar-cajon-libro").focus({ preventScroll: true });
  }

  /** Al cerrar una nota abierta desde aquí se regresa a la misma vista: filtro, orden y posición. */
  reabrir() {
    if (this.origen) this.abrir(this.origen);
  }

  /** Desde la historia: la espina sola, sin el cajón debajo. */
  abrirEspina(salida: SalidaEspina) {
    this.origen = undefined; // al cerrar una nota se queda en la página: no había cajón al que volver
    this.espina.abrir(this.titulo, this.mapa, this.notas, salida);
  }

  /** Atrás dentro de la espina: la ficha, el capítulo y por último la espina misma. */
  retrocederEspina() {
    return this.espina.retroceder();
  }

  alCerrar() {
    this.espina.cerrar();
    if (!this.visible) return;
    this.posicion = this.hoja.scrollTop;
    $("btn-notas").setAttribute("aria-expanded", "false");
    this.origen?.focus({ preventScroll: true });
    this.lista.replaceChildren();
  }

  // Vuelve al cajón recién estrenado: sin búsqueda, sin filtros, por posición y en el capítulo actual.
  private olvidar() {
    this.buscar.value = "";
    this.ordenar(false);
    this.hoja.querySelectorAll(".filtro-tipo, .filtro-color").forEach(b => b.setAttribute("aria-pressed", "false"));
    this.posicion = undefined;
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
    // Sin el total de marcas: registrar no es mostrar (revisión del 21-12, propuesta 15 de experiencia).
    $("titulo-cajon-libro").textContent = this.titulo;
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
    this.pintarFiltrosActivos();
    this.marcarCapituloActual();
  }

  private mostrarFiltros(abierto: boolean) {
    this.panelFiltros.hidden = !abierto;
    this.filtrar.setAttribute("aria-expanded", String(abierto));
    // El panel está arriba de la lista: si la hoja abrió a mitad de la lista, sube para que se vea.
    if (abierto) this.hoja.scrollTop = 0;
  }

  // Los filtros puestos se ven aunque el panel esté cerrado: «Filtrar» lleva un punto y,
  // debajo, cada filtro es una etiqueta con su ✕ para quitarlo de un toque.
  private pintarFiltrosActivos() {
    // (por separado: el [aria-pressed] de activos() solo se añade al último selector de una lista)
    const activos = [...this.activos(".filtro-tipo"), ...this.activos(".filtro-color")];
    this.filtrar.classList.toggle("con-filtros", activos.length > 0);
    const caja = $("filtros-activos-cajon");
    caja.hidden = activos.length === 0;
    caja.replaceChildren(...activos.map(b => {
      const etiqueta = document.createElement("button");
      etiqueta.className = "filtro-activo";
      const color = b.dataset.color;
      etiqueta.dataset.quitar = color ? `.filtro-color[data-color="${color}"]` : `.filtro-tipo[data-tipo="${b.dataset.tipo}"]`;
      if (color) {
        const muestra = document.createElement("i");
        muestra.style.setProperty("--color", color);
        etiqueta.append(muestra);
      } else etiqueta.append(b.textContent ?? "");
      etiqueta.setAttribute("aria-label", "Quitar el filtro " + (color ? "de color" : b.textContent));
      return etiqueta;
    }));
  }

  // Señala con «donde vas» el grupo del capítulo en el que va el lector (si tiene marcas).
  private marcarCapituloActual() {
    const i = this.mapa.capitulos.findIndex(c => this.fraccionActual >= c.desde && this.fraccionActual < c.hasta);
    const grupo = this.lista.querySelector<HTMLElement>(`.capitulo-cajon[data-capitulo="${i}"]`);
    grupo?.classList.add("donde-vas");
    return grupo;
  }

  // Abre la lista en el capítulo donde vas.
  private irACapituloActual() {
    const grupo = this.marcarCapituloActual();
    if (!grupo || this.porFecha) {
      this.hoja.scrollTop = 0;
      return;
    }
    const cabecera = this.hoja.querySelector("header")?.getBoundingClientRect().height ?? 0;
    this.hoja.scrollTop = Math.max(0, grupo.offsetTop - cabecera - 8);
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
  tipo.textContent = m.tipo === "nota_libro" && m.deCapitulo !== undefined ? "Cuaderno del capítulo" : nombres[m.tipo];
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
  if (m.tipo !== "nota_libro" && m.enCuaderno !== undefined) {
    const donde = document.createElement("span");
    donde.className = "ficha-a-mano";
    donde.textContent = "Su nota está en un cuaderno";
    boton.append(donde);
  }
  if (m.aMano) {
    const lapiz = document.createElement("span");
    lapiz.className = "ficha-a-mano";
    lapiz.textContent = "Escrita a mano";
    boton.append(lapiz);
  }
  fila.append(boton);
  return fila;
}

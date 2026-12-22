// La nota del capítulo y el cuaderno comparten el guardado de PantallaNotas.
// Solo hay un editor activo. Cambiar de entrada también termina la edición anterior.
import { abrirHoja, cerrarHoja } from "./hojas";
import { idNotaGeneral, nombreDeCapitulo } from "./core/escritas";
import { crearEntradaCuaderno, estaVacia, type Nota } from "./core/notas";
import type { Escritas } from "./escritas";
import { HojaEscrita } from "./hoja-escrita";
import type { Lector } from "./lector";
import { markdownAHtml } from "./markdown";
import { anotarCapitulo, cambiarNota, cuadernoDe, notasDe, nuevaEntrada, quitarNota } from "./notas";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Capitulo = NonNullable<ReturnType<Lector["capituloActual"]>>;
type EnOrden = (accion: () => Promise<void>) => Promise<void>;
/** Abre la hoja de una nota en Las notas. La nota se pide solo si de verdad se puede abrir. */
export type EscribirAMano = (nota: () => Promise<Nota>, nombre: string, cita?: string) => Promise<void>;

interface Edicion {
  editor: HTMLTextAreaElement;
  nota: Promise<Nota> | null;
  fila?: HTMLLIElement; // solo el cuaderno tiene una fila por entrada
}

export class HojasNotas {
  private capitulo = $("hoja-capitulo");
  private cuaderno = $("hoja-cuaderno");
  private lista = $("lista-cuaderno");
  private editorCapitulo = $<HTMLTextAreaElement>("editor-capitulo");
  private borrar = $("btn-borrar-capitulo");
  private edicion?: Edicion;
  private cfiCapitulo?: string;
  private libroCuaderno = "";
  private aMano = $("btn-cuaderno-a-mano");
  private hojaCapitulo: HojaEscrita;
  private hojaCuaderno: HojaEscrita;
  private crearNotaCapitulo?: () => Promise<Nota>;
  private nombreCapitulo = "";

  constructor(
    private dispositivo: Promise<string>,
    private enOrden: EnOrden,
    private alBorrar: (nota: Nota) => void, // ofrece «Deshacer»
    private escritas: Escritas,
    private escribir: EscribirAMano,
  ) {
    this.hojaCapitulo = new HojaEscrita(escritas, () => void enOrden(async () => {
      await this.guardar();
      const crear = this.crearNotaCapitulo;
      if (crear) await this.escribir(crear, this.nombreCapitulo);
    }));
    $("escrita-capitulo").replaceWith(this.hojaCapitulo.caja);
    const escribirCuaderno = () => void enOrden(async () => {
      const libroId = this.libroCuaderno;
      if (this.cuaderno.hidden) return;
      await this.terminarEntrada();
      // Esta nota no se guarda todavía: aparecerá en el cuaderno cuando su hoja tenga algo escrito.
      const dispositivoId = await this.dispositivo;
      const general = async () => crearEntradaCuaderno({ id: idNotaGeneral(libroId), libroId, dispositivoId });
      await this.escribir(general, "Cuaderno del libro");
    });
    this.hojaCuaderno = new HojaEscrita(escritas, escribirCuaderno);
    this.aMano.onclick = escribirCuaderno;
    this.borrar.onclick = () => void enOrden(async () => {
      if (!this.edicion?.nota || this.capitulo.hidden) return;
      // Las últimas letras pueden no estar guardadas todavía, y «Deshacer» debe devolverlas también.
      // Si se acaba de vaciar el texto, mejor recuperar lo que había.
      if (this.editorCapitulo.value.trim()) await this.guardar();
      const borrada = await quitarNota((await this.edicion.nota).id);
      this.edicion = undefined;
      await this.cerrar();
      if (borrada) this.alBorrar(borrada);
    });
  }

  get visible() {
    return !this.capitulo.hidden || !this.cuaderno.hidden;
  }

  async abrirCapitulo(libroId: string, actual: Capitulo, elegida?: Nota) {
    const existente = elegida ?? (await notasDe(libroId)).find((n) => n.tipo === "nota_capitulo" && n.ancla?.cfi === actual.cfi);
    this.cfiCapitulo = actual.cfi;
    $("titulo-capitulo").textContent = actual.etiqueta;
    this.borrar.hidden = !existente;
    this.editorCapitulo.value = existente?.contenido ?? "";
    const edicion: Edicion = { editor: this.editorCapitulo, nota: existente ? Promise.resolve(existente) : null };
    this.edicion = edicion;
    // La primera letra y el lápiz crean la misma nota. Conservamos la promesa para que cerrar
    // enseguida espere esa misma alta.
    const crear = () => {
      const ancla = { cfi: actual.cfi, fraccion: actual.fraccion, cita: "", prefijo: "", sufijo: "" };
      this.borrar.hidden = false;
      return edicion.nota ??= this.dispositivo.then((id) => anotarCapitulo(libroId, ancla, actual.etiqueta, id));
    };
    this.editorCapitulo.oninput = () => {
      if (!edicion.nota && this.editorCapitulo.value.trim()) void crear();
    };
    this.crearNotaCapitulo = crear;
    this.nombreCapitulo = nombreDeCapitulo(actual.posicion, actual.total, actual.etiqueta);
    this.hojaCapitulo.mostrar(existente);
    abrirHoja(this.capitulo);
    this.editorCapitulo.focus();
  }

  async abrirCuaderno(libroId: string, entradaId?: string) {
    const entradas = await cuadernoDe(libroId);
    this.libroCuaderno = libroId;
    this.lista.replaceChildren();
    for (const nota of entradas) this.lista.append(this.crearFila(nota));
    $("cuaderno-vacio").hidden = entradas.length > 0;
    this.ubicarLapiz();
    abrirHoja(this.cuaderno);
    this.lista.scrollTop = 0;
    const indice = entradas.findIndex(n => n.id === entradaId);
    if (indice >= 0) {
      const fila = this.lista.children[indice];
      fila.scrollIntoView({ block: "nearest" });
      fila.querySelector("button")?.focus({ preventScroll: true });
    } else $("btn-nueva-entrada").focus();
  }

  async agregarEntrada(libroId: string) {
    if (this.cuaderno.hidden) return;
    await this.terminarEntrada();
    const nota = await nuevaEntrada(libroId, await this.dispositivo);
    const fila = this.crearFila(nota);
    this.lista.prepend(fila);
    $("cuaderno-vacio").hidden = true;
    this.lista.scrollTop = 0;
    this.editarEntrada(fila, nota);
  }

  // Un solo lápiz para el cuaderno: arriba mientras no haya hoja y, después, junto a ella.
  private ubicarLapiz() {
    this.aMano.hidden = !this.escritas.puedeEscribir || !!this.filaGeneral();
  }

  private filaGeneral() {
    return Array.from(this.lista.children).find(li => (li as HTMLElement).dataset.notaId === idNotaGeneral(this.libroCuaderno));
  }

  /** Llegó tinta nueva de Las notas: se dibuja en la ventana abierta sin tocar lo que se escribe. */
  async actualizarEscritas() {
    if (!this.capitulo.hidden) this.hojaCapitulo.mostrar(await this.edicion?.nota ?? undefined);
    if (this.cuaderno.hidden) return;
    const general = (await cuadernoDe(this.libroCuaderno)).find(n => n.id === idNotaGeneral(n.libroId));
    if (!general) return;
    if (this.filaGeneral()) this.hojaCuaderno.mostrar(general);
    else this.reponer(general);
  }

  get cfiAbierto() {
    return this.capitulo.hidden ? undefined : this.cfiCapitulo;
  }

  /** Vuelve a mostrar una nota recuperada si su hoja está abierta. No abre ninguna. */
  reponer(nota: Nota) {
    if (nota.tipo === "nota_libro" && !this.cuaderno.hidden) {
      const fila = this.crearFila(nota);
      // La lista va de la más reciente a la más antigua.
      const siguiente = Array.from(this.lista.children)
        .find(li => (li.querySelector("time")?.dateTime ?? "") < nota.creadoEn);
      this.lista.insertBefore(fila, siguiente ?? null);
      this.ubicarLapiz();
      $("cuaderno-vacio").hidden = true;
    } else if (nota.tipo === "nota_capitulo" && !this.capitulo.hidden && this.cfiCapitulo === nota.ancla?.cfi &&
        this.edicion && !this.edicion.nota) {
      // Sin esto, la hoja seguiría en blanco y lo que se escribiera crearía una segunda nota.
      this.edicion.nota = Promise.resolve(nota);
      this.editorCapitulo.value = nota.contenido;
      this.borrar.hidden = false;
      this.hojaCapitulo.mostrar(nota);
    }
  }

  private crearFila(nota: Nota) {
    const fila = document.createElement("li");
    fila.className = "entrada-cuaderno";
    fila.dataset.notaId = nota.id;
    const fecha = document.createElement("time");
    fecha.dateTime = nota.creadoEn;
    fecha.textContent = new Date(nota.creadoEn).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
    const texto = document.createElement("div");
    texto.className = "texto-entrada";
    texto.innerHTML = markdownAHtml(nota.contenido);
    const editar = document.createElement("button");
    editar.textContent = "Editar";
    const abrir = () => void this.enOrden(async () => {
      if (!fila.isConnected || this.cuaderno.hidden) return;
      await this.terminarEntrada();
      this.editarEntrada(fila, nota);
    });
    texto.onclick = abrir;
    editar.onclick = abrir;
    fila.append(fecha, editar);
    if (this.escritas.conTinta(nota)) {
      this.hojaCuaderno.mostrar(nota);
      fila.append(this.hojaCuaderno.caja);
    }
    fila.append(texto);
    return fila;
  }

  private editarEntrada(fila: HTMLLIElement, nota: Nota) {
    const editor = document.createElement("textarea");
    editor.rows = 4;
    editor.setAttribute("aria-label", "Entrada del cuaderno");
    const conTinta = this.escritas.conTinta(nota);
    editor.placeholder = conTinta ? "Escribe aquí…" : "Escribe aquí… Vacía la entrada y ciérrala para borrarla.";
    editor.value = nota.contenido;
    const cerrar = document.createElement("button");
    cerrar.textContent = "Cerrar entrada";
    cerrar.onclick = () => void this.enOrden(() => this.terminarEntrada());
    fila.replaceChildren(fila.querySelector("time")!, cerrar, ...(conTinta ? [this.hojaCuaderno.caja] : []), editor);
    this.edicion = { editor, nota: Promise.resolve(nota), fila };
    editor.focus();
  }

  private async terminarEntrada() {
    const fila = this.edicion?.fila;
    if (!fila || !this.edicion?.nota) return;
    // Con tinta, quedarse sin texto no la deja vacía: cerrarla no puede borrarla.
    const nota = await this.edicion.nota;
    if (!estaVacia({ ...nota, contenido: this.edicion.editor.value }, this.escritas.conTinta(nota))) {
      await this.guardar();
      fila.replaceWith(this.crearFila(await this.edicion.nota));
    } else {
      // Mientras escribe puede vaciarla para empezar de nuevo. Solo cerrar confirma el borrado.
      const borrada = await quitarNota((await this.edicion.nota).id);
      fila.remove();
      // Conserva el último texto guardado. Una entrada que nunca tuvo texto no es una pérdida.
      if (borrada?.contenido) this.alBorrar(borrada);
      $("cuaderno-vacio").hidden = this.lista.childElementCount > 0;
    }
    this.edicion = undefined;
  }

  async guardar() {
    const edicion = this.edicion;
    if (!edicion?.nota) return;
    const nota = await edicion.nota;
    const contenido = edicion.editor.value.trim();
    if (contenido === nota.contenido) return;
    if (edicion.fila && estaVacia({ ...nota, contenido }, this.escritas.conTinta(nota))) return;
    const guardada = await cambiarNota(nota.id, { contenido });
    edicion.nota = Promise.resolve(guardada);
  }

  async alMoverse(actual: Capitulo | null) {
    if (this.cfiCapitulo && this.cfiCapitulo !== actual?.cfi) await this.cerrar();
    else await this.guardar();
  }

  async cerrar() {
    if (this.edicion?.fila) await this.terminarEntrada();
    else await this.guardar();
    this.edicion = undefined;
    this.cfiCapitulo = undefined;
    this.editorCapitulo.oninput = null;
    this.crearNotaCapitulo = undefined;
    this.hojaCapitulo.vaciar();
    this.hojaCuaderno.vaciar();
    if (this.visible) cerrarHoja();
  }
}

// El cuaderno de un capítulo y el del libro comparten el guardado de PantallaNotas.
// Cada uno es una lista de entradas. El del capítulo tiene además, arriba, su texto libre.
// Solo se edita una entrada a la vez: abrir otra termina la edición anterior.
import { abrirHoja, cerrarHoja } from "./hojas";
import { entradasDeCapitulo, esDeLugar, esEntradaEnlazada, nombreDeLugar } from "./core/cuadernos";
import { idNotaGeneral, nombreDeCapitulo } from "./core/escritas";
import { crearEntradaCuaderno, crearNotaCapitulo, estaVacia, type Nota } from "./core/notas";
import type { Escritas } from "./escritas";
import { HojaEscrita } from "./hoja-escrita";
import type { Lector } from "./lector";
import { markdownAHtml } from "./markdown";
import { anotarCapitulo, cambiarNota, cuadernoDe, notasDe, nuevaEntrada, quitarNota } from "./notas";
import { listarNotasDeLibro } from "./almacen";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Capitulo = NonNullable<ReturnType<Lector["capituloActual"]>>;
type EnOrden = (accion: () => Promise<void>) => Promise<void>;

export const NOMBRE_CUADERNO = "Cuaderno del libro";
const ABRIR = "Abrir el cuaderno a mano"; // para mirarlo o seguir en él: no empieza ninguna nota
export const nombreDelCapitulo = (c: Capitulo) => nombreDeCapitulo(c.posicion, c.total, c.etiqueta);

/**
 * Guarda hasta que no quede nada por guardar. Mientras la base de datos escribe se pueden teclear más
 * letras: quien después vaya a cerrar el editor o a cambiar su texto las borraría sin que nadie se entere.
 */
export async function guardarHastaElFinal(editor: HTMLTextAreaElement, guardar: () => Promise<void>) {
  let antes: string;
  do {
    antes = editor.value;
    await guardar();
  } while (editor.value !== antes);
}

/** Lo que estas hojas le piden a PantallaNotas. */
export interface AccionesHojas {
  enOrden: EnOrden;
  alBorrar(nota: Nota): void; // ofrece «Deshacer»
  /** Abre la hoja de una nota en Las notas. La nota se pide solo si de verdad se puede abrir. */
  escribir(nota: () => Promise<Nota>, nombre: string, cita?: string): Promise<unknown>;
  /**
   * Empieza una nota a mano en el cuaderno del libro, o en el de ese capítulo, con su etiqueta y su
   * lugar. Devuelve false si esta versión de Las notas no sabe poner etiquetas.
   */
  escribirNueva(capitulo?: Capitulo): Promise<boolean>;
  /** Abre Las notas junto al enlace de una entrada. */
  escribirEntrada(entrada: Nota): Promise<unknown>;
  /** Va al pasaje de una entrada, por su id. */
  seguir(entradaId: string): void;
  /** El color del subrayado al que lleva una entrada, si todavía existe. */
  colorDe(entrada: Nota): string | undefined;
}

interface Edicion {
  editor: HTMLTextAreaElement;
  nota: Promise<Nota> | null;
}
interface EdicionEntrada {
  editor: HTMLTextAreaElement;
  nota: Nota;
  fila: HTMLLIElement;
}

export class HojasNotas {
  private capitulo = $("hoja-capitulo");
  private cuaderno = $("hoja-cuaderno");
  private lista = $("lista-cuaderno");
  private listaCapitulo = $("lista-capitulo");
  private editorCapitulo = $<HTMLTextAreaElement>("editor-capitulo");
  private borrar = $("btn-borrar-capitulo");
  private texto?: Edicion; // el texto libre del capítulo
  private entrada?: EdicionEntrada; // la entrada que se está editando, en cualquiera de los dos
  private cfiCapitulo?: string;
  private libroId = "";
  private nuevaEnCuaderno = $("btn-cuaderno-a-mano");
  private nuevaEnCapitulo = $("btn-capitulo-a-mano");
  private capituloAbierto?: Capitulo;
  private hojaCapitulo: HojaEscrita;
  private hojaCuaderno: HojaEscrita;
  private notaParaAbrir?: () => Promise<Nota>;
  private nombreCapitulo = "";

  constructor(private dispositivo: Promise<string>, private escritas: Escritas, private acciones: AccionesHojas) {
    const { enOrden } = acciones;
    const abrirCapitulo = async () => {
      if (this.notaParaAbrir) await acciones.escribir(this.notaParaAbrir, this.nombreCapitulo);
    };
    this.hojaCapitulo = new HojaEscrita(escritas, () => void enOrden(async () => {
      await this.guardar();
      await abrirCapitulo();
    }), id => acciones.seguir(id));
    this.nuevaEnCapitulo.onclick = () => void enOrden(async () => {
      if (!this.capituloAbierto) return;
      await this.guardar();
      if (!await acciones.escribirNueva(this.capituloAbierto)) await abrirCapitulo();
    });
    $("escrita-capitulo").replaceWith(this.hojaCapitulo.caja);
    const abrirCuaderno = async () => {
      const { libroId } = this;
      // Esta nota no se guarda todavía: aparecerá en el cuaderno cuando su hoja tenga algo escrito.
      const dispositivoId = await this.dispositivo;
      const general = async () => crearEntradaCuaderno({ id: idNotaGeneral(libroId), libroId, dispositivoId });
      await acciones.escribir(general, NOMBRE_CUADERNO);
    };
    const enCuaderno = (accion: () => Promise<void>) => void enOrden(async () => {
      if (this.cuaderno.hidden) return;
      await this.terminarEntrada();
      await accion();
    });
    this.hojaCuaderno = new HojaEscrita(escritas, () => enCuaderno(abrirCuaderno), id => acciones.seguir(id));
    this.nuevaEnCuaderno.onclick = () => enCuaderno(async () => {
      if (!await acciones.escribirNueva()) await abrirCuaderno();
    });
    this.borrar.onclick = () => void enOrden(async () => {
      if (!this.texto?.nota || this.capitulo.hidden) return;
      // Las últimas letras pueden no estar guardadas todavía, y «Deshacer» debe devolverlas también.
      // Si se acaba de vaciar el texto, mejor recuperar lo que había.
      if (this.editorCapitulo.value.trim()) await this.guardarTodo();
      const borrada = await quitarNota((await this.texto.nota).id);
      this.texto = undefined;
      await this.cerrar();
      if (borrada) acciones.alBorrar(borrada);
    });
  }

  get visible() {
    return !this.capitulo.hidden || !this.cuaderno.hidden;
  }

  /** `elegida`: la nota del capítulo, si ya se tiene. `entradaId`: la entrada que se quiere ver. */
  async abrirCapitulo(libroId: string, actual: Capitulo, elegida?: Nota, entradaId?: string) {
    const existente = elegida ?? (await notasDe(libroId)).find((n) => n.tipo === "nota_capitulo" && n.ancla?.cfi === actual.cfi);
    const entradas = entradasDeCapitulo(await listarNotasDeLibro(libroId), actual.cfi).filter(n => this.seVe(n));
    this.libroId = libroId;
    this.capituloAbierto = actual;
    this.nuevaEnCapitulo.hidden = !this.escritas.puedeEscribir;
    this.cfiCapitulo = actual.cfi;
    $("titulo-capitulo").textContent = actual.etiqueta;
    this.borrar.hidden = !existente;
    this.editorCapitulo.value = existente?.contenido ?? "";
    const texto: Edicion = { editor: this.editorCapitulo, nota: existente ? Promise.resolve(existente) : null };
    this.texto = texto;
    // La primera letra crea la nota. Conservamos la promesa para que cerrar enseguida espere esa
    // misma alta.
    const ancla = { cfi: actual.cfi, fraccion: actual.fraccion, cita: "", prefijo: "", sufijo: "" };
    const crear = () => {
      this.borrar.hidden = false;
      return texto.nota ??= this.dispositivo.then((id) => anotarCapitulo(libroId, ancla, actual.etiqueta, id));
    };
    this.editorCapitulo.oninput = () => {
      if (!texto.nota && this.editorCapitulo.value.trim()) void crear();
    };
    // Esta nota no se guarda: sirve para encontrar la hoja del capítulo, que puede tener tinta aunque
    // nadie haya tecleado nada.
    const enBlanco = crearNotaCapitulo({ libroId, dispositivoId: "", ancla, capitulo: actual.etiqueta });
    // Abrir el cuaderno para mirarlo no crea nada si sus entradas ya lo representan. Se mira la lista
    // en ese momento: la primera pudo llegar con la hoja abierta.
    this.notaParaAbrir = async () => texto.nota ?? (this.listaCapitulo.childElementCount ? enBlanco : crear());
    this.nombreCapitulo = nombreDelCapitulo(actual);
    this.hojaCapitulo.mostrar(existente ?? enBlanco, "", ABRIR);
    this.listaCapitulo.replaceChildren(...entradas.map(n => this.crearFila(n)));
    abrirHoja(this.capitulo);
    if (!this.verEntrada(entradaId)) this.editorCapitulo.focus();
  }

  async abrirCuaderno(libroId: string, entradaId?: string) {
    const entradas = (await cuadernoDe(libroId)).filter(n => this.seVe(n));
    this.libroId = libroId;
    this.nuevaEnCuaderno.hidden = !this.escritas.puedeEscribir;
    this.lista.replaceChildren();
    for (const nota of entradas) this.lista.append(this.crearFila(nota));
    $("cuaderno-vacio").hidden = entradas.length > 0;
    abrirHoja(this.cuaderno);
    this.lista.scrollTop = 0;
    if (!this.verEntrada(entradaId)) $("btn-nueva-entrada").focus();
  }

  private verEntrada(id?: string) {
    const fila = id ? this.filaDe(id) : undefined;
    fila?.scrollIntoView({ block: "nearest" });
    fila?.querySelector("button")?.focus({ preventScroll: true });
    return !!fila;
  }

  private filaDe(id: string) {
    return [...this.lista.children, ...this.listaCapitulo.children]
      .find((li): li is HTMLLIElement => (li as HTMLElement).dataset.notaId === id);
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

  /** Una nota que se empezó a mano y se quedó en blanco no ocupa sitio en el cuaderno. */
  private seVe(nota: Nota) {
    return !esDeLugar(nota) || !estaVacia(nota, this.escritas.conTinta(nota));
  }

  /** Llegó tinta nueva de Las notas: se dibuja en la ventana abierta sin tocar lo que se escribe. */
  async actualizarEscritas() {
    if (!this.visible) return;
    const notas = await listarNotasDeLibro(this.libroId);
    if (!this.capitulo.hidden) {
      const ancla = { cfi: this.cfiCapitulo!, fraccion: 0, cita: "", prefijo: "", sufijo: "" };
      this.hojaCapitulo.mostrar(await this.texto?.nota ??
        crearNotaCapitulo({ libroId: this.libroId, dispositivoId: "", ancla, capitulo: "" }), "", ABRIR);
    }
    // A una entrada puede haberle llegado su primera tinta: cambia lo que ofrece, o aparece.
    for (const nota of notas) {
      if (!esEntradaEnlazada(nota) || nota.borrado) continue;
      const fila = this.filaDe(nota.id);
      if (!fila) { if (this.seVe(nota)) this.reponer(nota); }
      else if (this.entrada?.fila !== fila) fila.replaceWith(this.crearFila(nota));
    }
    if (this.cuaderno.hidden) return;
    const general = notas.find(n => n.id === idNotaGeneral(this.libroId) && !n.borrado);
    if (!general) return;
    if (this.filaDe(general.id)) this.hojaCuaderno.mostrar(general, "", ABRIR);
    else this.reponer(general);
  }

  get cfiAbierto() {
    return this.capitulo.hidden ? undefined : this.cfiCapitulo;
  }

  /** Vuelve a mostrar una nota recuperada si su hoja está abierta. No abre ninguna. */
  reponer(nota: Nota) {
    if (nota.capituloCfi) {
      if (this.cfiAbierto !== nota.capituloCfi) return;
      // La lista del capítulo sigue el orden del libro.
      const siguiente = Array.from(this.listaCapitulo.children)
        .find(li => Number((li as HTMLElement).dataset.fraccion) > (nota.ancla?.fraccion ?? 0));
      this.listaCapitulo.insertBefore(this.crearFila(nota), siguiente ?? null);
    } else if (nota.tipo === "nota_libro" && !this.cuaderno.hidden) {
      const fila = this.crearFila(nota);
      // La lista va de la más reciente a la más antigua.
      const siguiente = Array.from(this.lista.children)
        .find(li => (li.querySelector("time")?.dateTime ?? "") < nota.creadoEn);
      this.lista.insertBefore(fila, siguiente ?? null);
      $("cuaderno-vacio").hidden = true;
    } else if (nota.tipo === "nota_capitulo" && this.cfiAbierto === nota.ancla?.cfi && this.texto && !this.texto.nota) {
      // Sin esto, la hoja seguiría en blanco y lo que se escribiera crearía una segunda nota.
      this.texto.nota = Promise.resolve(nota);
      this.editorCapitulo.value = nota.contenido;
      this.borrar.hidden = false;
      this.hojaCapitulo.mostrar(nota, "", ABRIR);
    }
  }

  private crearFila(nota: Nota) {
    const fila = document.createElement("li");
    fila.className = "entrada-cuaderno";
    fila.dataset.notaId = nota.id;
    fila.dataset.fraccion = String(nota.ancla?.fraccion ?? "");
    const fecha = document.createElement("time");
    fecha.dateTime = nota.creadoEn;
    fecha.textContent = new Date(nota.creadoEn).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
    const texto = document.createElement("div");
    texto.className = "texto-entrada";
    texto.innerHTML = markdownAHtml(nota.contenido);
    const editar = document.createElement("button");
    editar.textContent = "Editar";
    const abrir = () => void this.acciones.enOrden(async () => {
      if (!fila.isConnected || !this.visible) return;
      await this.terminarEntrada();
      this.editarEntrada(fila, nota);
    });
    texto.onclick = abrir;
    editar.onclick = abrir;
    fila.append(fecha, editar);
    if (esEntradaEnlazada(nota)) fila.append(this.enlaceAlPasaje(nota), ...this.lapizDeEntrada(nota));
    else if (this.escritas.conTinta(nota)) {
      this.hojaCuaderno.mostrar(nota, "", ABRIR);
      fila.append(this.hojaCuaderno.caja);
    }
    fila.append(texto);
    return fila;
  }

  /** La cita, con el color de su subrayado, lleva a su sitio en el libro. */
  private enlaceAlPasaje(nota: Nota) {
    const enlace = document.createElement("button");
    enlace.className = "enlace-pasaje";
    enlace.style.setProperty("--color-nota", this.acciones.colorDe(nota) ?? "transparent");
    const cita = document.createElement("span");
    cita.textContent = nota.ancla?.cita || nombreDeLugar(nota);
    enlace.setAttribute("aria-label", "Ir a ese lugar del libro: " + cita.textContent);
    enlace.append(cita);
    enlace.onclick = () => this.acciones.seguir(nota.id);
    const caja = document.createElement("div");
    caja.append(enlace);
    return caja;
  }

  // La hoja es de todo el cuaderno y ya se ve arriba. Repetirla en cada entrada la haría interminable.
  private lapizDeEntrada(nota: Nota): HTMLElement[] {
    const tinta = this.escritas.conTinta(nota);
    if (!tinta && !this.escritas.puedeEscribir) return [];
    const caja = document.createElement("div");
    caja.className = "entrada-a-mano";
    if (tinta) {
      const senal = document.createElement("span");
      senal.className = "ficha-a-mano";
      senal.textContent = "Escrita a mano";
      caja.append(senal);
    }
    if (this.escritas.puedeEscribir) {
      const lapiz = document.createElement("button");
      lapiz.className = "btn-lapiz";
      lapiz.textContent = tinta ? "Seguir escribiendo a mano" : "Escribir a mano";
      lapiz.onclick = () => void this.acciones.enOrden(async () => {
        await this.guardar();
        await this.acciones.escribirEntrada(nota);
      });
      caja.append(lapiz);
    }
    return [caja];
  }

  private editarEntrada(fila: HTMLLIElement, nota: Nota) {
    const editor = document.createElement("textarea");
    editor.rows = 4;
    editor.setAttribute("aria-label", "Entrada del cuaderno");
    const enlazada = esEntradaEnlazada(nota);
    const conTinta = this.escritas.conTinta(nota);
    editor.placeholder = enlazada || conTinta ? "Escribe aquí…" : "Escribe aquí… Vacía la entrada y ciérrala para borrarla.";
    editor.value = nota.contenido;
    const cerrar = document.createElement("button");
    cerrar.textContent = "Cerrar entrada";
    cerrar.onclick = () => void this.acciones.enOrden(() => this.terminarEntrada());
    const partes: Node[] = [fila.querySelector("time")!, cerrar];
    if (enlazada) partes.push(this.enlaceAlPasaje(nota));
    else if (conTinta) partes.push(this.hojaCuaderno.caja);
    partes.push(editor);
    if (enlazada) {
      const borrar = document.createElement("button");
      borrar.className = "borrar-entrada";
      borrar.textContent = "Borrar entrada";
      borrar.onclick = () => void this.acciones.enOrden(() => this.borrarEntrada(fila));
      partes.push(borrar);
    }
    fila.replaceChildren(...partes);
    this.entrada = { editor, nota, fila };
    editor.focus();
  }

  private async borrarEntrada(fila: HTMLLIElement) {
    if (this.entrada?.fila !== fila) return;
    // «Deshacer» devuelve también las últimas letras. Si se acaba de vaciar, vuelve lo que había.
    if (this.entrada.editor.value.trim()) await guardarHastaElFinal(this.entrada.editor, () => this.guardarEntrada());
    const borrada = await quitarNota(this.entrada.nota.id);
    this.entrada = undefined;
    fila.remove();
    $("cuaderno-vacio").hidden = this.lista.childElementCount > 0;
    if (borrada) this.acciones.alBorrar(borrada);
  }

  private async terminarEntrada() {
    if (!this.entrada) return;
    const { fila, nota, editor } = this.entrada;
    // Una entrada enlazada no se borra por quedarse sin texto: su cita, o su tinta, sigue diciendo algo.
    if (esEntradaEnlazada(nota) || !estaVacia({ ...nota, contenido: editor.value }, this.escritas.conTinta(nota))) {
      await guardarHastaElFinal(editor, () => this.guardarEntrada());
      fila.replaceWith(this.crearFila(this.entrada.nota));
    } else {
      // Mientras escribe puede vaciarla para empezar de nuevo. Solo cerrar confirma el borrado.
      const borrada = await quitarNota(nota.id);
      fila.remove();
      // Conserva el último texto guardado. Una entrada que nunca tuvo texto no es una pérdida.
      if (borrada?.contenido) this.acciones.alBorrar(borrada);
      $("cuaderno-vacio").hidden = this.lista.childElementCount > 0;
    }
    this.entrada = undefined;
  }

  private async guardarEntrada() {
    if (!this.entrada) return;
    const { nota, editor } = this.entrada;
    const contenido = editor.value.trim();
    if (contenido === nota.contenido) return;
    if (!esEntradaEnlazada(nota) && estaVacia({ ...nota, contenido }, this.escritas.conTinta(nota))) return;
    this.entrada.nota = await cambiarNota(nota.id, { contenido });
  }

  async guardar() {
    await this.guardarEntrada();
    const { texto } = this;
    if (!texto?.nota) return;
    const nota = await texto.nota;
    const contenido = texto.editor.value.trim();
    if (contenido === nota.contenido) return;
    texto.nota = Promise.resolve(await cambiarNota(nota.id, { contenido }));
  }

  async alMoverse(actual: Capitulo | null) {
    if (this.cfiCapitulo && this.cfiCapitulo !== actual?.cfi) await this.cerrar();
    else await this.guardar();
  }

  private guardarTodo() {
    return guardarHastaElFinal(this.editorCapitulo, () => this.guardar());
  }

  async cerrar() {
    await this.guardarTodo();
    await this.terminarEntrada();
    this.texto = undefined;
    this.cfiCapitulo = undefined;
    this.editorCapitulo.oninput = null;
    this.capituloAbierto = this.notaParaAbrir = undefined;
    this.listaCapitulo.replaceChildren();
    this.hojaCapitulo.vaciar();
    this.hojaCuaderno.vaciar();
    if (this.visible) cerrarHoja();
  }
}

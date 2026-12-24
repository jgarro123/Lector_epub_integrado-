// La barra de selección y el globo de cada pasaje. Las otras dos hojas (capítulo y
// cuaderno) comparten su turno de escritura para guardar antes de cambiar de editor.
//
// La nota se guarda SOLA, sin botón (§8.3): poco después de dejar de escribir, y también al
// cerrar el globo, al cambiar color o estilo, al pasar de página o al volver a la biblioteca.
//
// El aspecto final lo define el diseño (docs/diseno.md); aquí el marcado es semántico.
import type { Lector, Marca, Seleccion } from "./lector";
import type { EstiloMarca, Nota } from "./core/notas";
import { esLarga, estaVacia, ultimoColor } from "./core/notas";
import {
  crearEntradaDeLugar, cuadernoDeEntrada, DESTINOS, entradaDePasaje, nombreDeLugar, pasajeDe, puedeIrACuaderno, type Cuaderno, type Destino, type Lugar,
} from "./core/cuadernos";
import { esDeLaNota, esSuHoja, etiqueta, type Escrita } from "./core/escritas";
import type { Escritas } from "./escritas";
import { avisarEscritas, HojaEscrita } from "./hoja-escrita";
import { EXPLICACION } from "./las-notas";
import { markdownAHtml } from "./markdown";
import { anotarEnCuaderno, anotarMargen, cambiarNota, marcarPagina, mudarNota, paletaDe, quitarNota, recuperarNota, subrayar } from "./notas";
import { cargarNota, guardarNota, listarNotasDeLibro } from "./almacen";
import { AvisoDeshacer } from "./aviso-deshacer";
import { alGuardarCambio } from "./cola-sync";
import { CajonLibro } from "./cajon-libro";
import type { SalidaEspina } from "./espina";
import { guardarHastaElFinal, HojasNotas, NOMBRE_CUADERNO, nombreDelCapitulo } from "./hojas-notas";
import { abrirHoja, cerrarHoja } from "./hojas";
import { marcadorEnPagina, Marcadores, ubicacionMarcador } from "./marcadores";
import { letraEnUso } from "./tipografia";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// Cuánto se espera tras la última tecla para guardar (lo bastante para no guardar a cada letra).
export const ESPERA_GUARDADO_MS = 600;

// Qué dice el lápiz según dónde va a escribir, para que no haya sorpresas al salir de la app.
const ROTULO_LAPIZ: Record<Destino, string> = {
  suelta: "Escribir a mano", capitulo: "Escribir a mano en el capítulo", libro: "Escribir a mano en el libro",
};
const VER_CUADERNO: Record<Cuaderno, string> = {
  capitulo: "Ver en el cuaderno del capítulo", libro: "Ver en el cuaderno del libro",
};
const CLAVE_DESTINO = "mi-lector.destino:"; // el último usado en cada libro, en este dispositivo

const ESTILOS: { estilo: EstiloMarca; nombre: string }[] = [
  { estilo: "fondo", nombre: "Fondo" },
  { estilo: "linea", nombre: "Línea" },
  { estilo: "ondulado", nombre: "Ondulado" },
];

export class PantallaNotas {
  private libroId: string | null = null;
  private notas = new Map<string, Nota>(); // por id, incluso si comparten el CFI
  private seleccion: Seleccion | null = null;
  private estilo: EstiloMarca = "fondo"; // el último estilo elegido se mantiene al seguir subrayando
  private color?: string; // lo mismo con el color, mientras el libro esté abierto
  private abierta: Nota | null = null; // nota que muestra el globo
  private destino: Destino = "suelta"; // dónde se lee y se escribe: en ella misma o en un cuaderno
  private entradaId?: string; // la entrada que enseña el globo, si está en un cuaderno
  private escribiendo?: string; // la entrada que se fue a escribir a mano, hasta que se vuelve
  private cfiTocado?: string; // puede ser una continuación en otro capítulo
  cerrando = false; // la nota ya no se ve, pero todavía se está guardando
  private desdeCajon = false; // al cerrarla se regresa al cajón
  private pendiente: ReturnType<typeof setTimeout> | undefined; // guardado programado
  private avisoGuardada: ReturnType<typeof setTimeout> | undefined;
  private ultimoCierre?: Promise<void>;
  private turno: Promise<void> = Promise.resolve();
  private hojas: HojasNotas;
  private marcadores: Marcadores;
  private aviso: AvisoDeshacer;
  private hojaGlobo: HojaEscrita; // lo escrito a mano en la nota del globo

  private barra = $("barra-seleccion");
  private globo = $("globo-nota");
  private cajon: CajonLibro;

  constructor(
    private lector: Lector,
    private dispositivo: Promise<string>,
    private escritas: Escritas,
  ) {
    const conTinta = (nota: Nota) => this.escritas.conTinta(nota);
    this.aviso = new AvisoDeshacer(nota => void this.enOrden(() => this.deshacerBorrado(nota)));
    this.hojas = new HojasNotas(dispositivo, escritas, {
      enOrden: accion => this.enOrden(accion),
      alBorrar: nota => this.avisarBorrado(nota),
      escribir: (nota, nombre, cita) => this.escribirAMano(nota, { nombre, cita }),
      escribirNueva: capitulo => this.escribirNueva(capitulo?.cfi),
      escribirEntrada: entrada => this.escribirEnCuaderno(cuadernoDeEntrada(entrada), entrada.ancla!.cfi,
        entrada.ancla!.cita || nombreDeLugar(entrada), async () => entrada),
      seguir: id => void this.seguirEnlace(id),
      colorDe: entrada => entrada.enlaces.map(id => this.notas.get(id)?.color).find(Boolean),
    });
    this.hojaGlobo = new HojaEscrita(escritas, () => void this.enOrden(() => this.escribirAbierta()),
      id => void this.seguirEnlace(id));
    $("escrita-globo").replaceWith(this.hojaGlobo.caja);
    this.marcadores = new Marcadores(nota => void this.enOrden(async () => {
      await this.cerrarEditores();
      this.mostrarGlobo(nota, { foco: true });
    }), conTinta);
    this.cajon = new CajonLibro(
      origen => void this.enOrden(async () => {
        const abierto = this.cajon.visible;
        await this.cerrarEditores();
        if (!abierto && this.libroId) this.cajon.abrir(origen);
      }),
      (id, destino) => void this.enOrden(() => this.abrirFicha(id, destino)),
      lector,
      () => void this.enOrden(async () => {
        await this.cerrarEditores();
        if (this.libroId) await this.hojas.abrirCuaderno(this.libroId);
        this.desdeCajon = true;
      }),
      fraccion => void this.enOrden(async () => {
        await this.cerrarEditores();
        await this.lector.saltarACapitulo(fraccion);
      }),
      escritas,
    );
    // La misma confirmación de IndexedDB cubre los cambios de todas las hojas.
    alGuardarCambio(cambio => {
      if (cambio.tipo === "notas" && cambio.fila.libroId === this.libroId) {
        this.cajon.cambiar(this.lector.paraMapa(cambio.fila));
      }
    });
    $("btn-volver-salto").onclick = () => void this.enOrden(async () => {
      await this.cerrarEditores();
      await this.lector.volverDelSalto();
    });
    $("btn-quedarse").onclick = () => this.lector.quedarseAqui();
    $("esquina-pagina").onclick = () => void this.enOrden(() => this.marcarPagina());
    const continuar = $("btn-continuar-seleccion");
    continuar.onmousedown = (ev) => ev.preventDefault();
    continuar.onclick = () => void this.enOrden(() => this.lector.continuarSeleccion());
    // Al cambiar de herramientas con el dedo, el foco permanece en el EPUB
    // para que el navegador conserve la selección y sus manijas.
    this.barra.addEventListener("mousedown", (ev) => {
      if ((ev.target as Element).closest("button")) ev.preventDefault();
    });
    $("btn-mas-seleccion").onclick = (ev) => {
      this.barra.classList.add("mas");
      if (!ev.detail) $("btn-volver-colores").focus({ preventScroll: true });
    };
    $("btn-volver-colores").onclick = (ev) => {
      this.barra.classList.remove("mas");
      if (!ev.detail) $("btn-mas-seleccion").focus({ preventScroll: true });
    };
    this.barra.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      if (this.barra.classList.contains("mas")) $("btn-volver-colores").click();
      else this.lector.limpiarSeleccion();
    });
    window.addEventListener("resize", () => {
      if (this.seleccion) this.ubicarBarra();
    });
    $("btn-nota-seleccion").onclick = () => void this.enOrden(() => this.subrayarConNota());
    $("btn-margen-seleccion").onclick = () => void this.enOrden(() => this.anotarMargen());
    $("btn-nota-siguiente").onclick = () => void this.enOrden(() => this.siguienteNota());
    $("btn-cajon-capitulo").onclick = () => void this.enOrden(async () => {
      await this.cerrarEditores();
      const actual = this.lector.capituloActual();
      if (actual && this.libroId) await this.hojas.abrirCapitulo(this.libroId, actual);
      this.desdeCajon = true;
    });
    $("btn-cajon-cuaderno").onclick = () => void this.enOrden(async () => {
      if (!this.libroId) return;
      await this.cerrarEditores();
      await this.hojas.abrirCuaderno(this.libroId);
      await this.hojas.agregarEntrada(this.libroId);
      this.desdeCajon = true;
    });
    $("btn-nueva-entrada").onclick = () => void this.enOrden(async () => {
      if (this.libroId) await this.hojas.agregarEntrada(this.libroId);
    });
    for (const id of ["btn-cerrar-capitulo", "btn-cerrar-cuaderno", "btn-cerrar-cajon-libro"]) {
      $(id).addEventListener("click", () => void this.cerrarUna());
    }
    $<HTMLInputElement>("color-amplio-seleccion").addEventListener("change", (e) =>
      this.elegirColor((e.target as HTMLInputElement).value),
    );
    $<HTMLInputElement>("color-amplio-globo").addEventListener("change", (e) =>
      this.cambiarAbierta({ color: (e.target as HTMLInputElement).value }),
    );
    // Elegir dónde vive la nota no quita el cursor ni esconde el teclado.
    $("destinos-nota").addEventListener("mousedown", ev => ev.preventDefault());
    $("destinos-nota").onclick = ev => {
      const destino = (ev.target as Element).closest<HTMLElement>("[data-destino]")?.dataset.destino as Destino | undefined;
      if (destino) void this.enOrden(() => this.elegirDestino(destino));
    };
    $("btn-ver-cuaderno").onclick = () => void this.enOrden(() => this.verEnCuaderno());
    // Tocar el texto de una nota lo vuelve editable.
    $("globo-contenido").addEventListener("click", () => this.abrirEditor(true));
    // Cambiar el color mientras se escribe no quita el cursor ni esconde el teclado.
    $("colores-globo").addEventListener("mousedown", ev => ev.preventDefault());
    // Mientras se escribe, se guarda poco después de la última tecla.
    document.addEventListener("input", (ev) => {
      if (!(ev.target instanceof HTMLTextAreaElement) || !ev.target.closest("#globo-nota, .hoja-notas")) return;
      this.limpiarAviso();
      clearTimeout(this.pendiente);
      this.pendiente = setTimeout(() => void this.guardarPendiente(), ESPERA_GUARDADO_MS);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) void this.guardarPendiente();
    });
    $("btn-cerrar-globo").onclick = () => void this.cerrarUna();
    // Un solo toque: no hace falta confirmar porque el borrado se puede deshacer.
    $("btn-borrar-nota").onclick = () => void this.enOrden(() => this.borrarAbierta());
  }

  // Un cierre, un cambio de color o un segundo guardado esperan a la escritura anterior.
  private enOrden(accion: () => Promise<void>): Promise<void> {
    const actual = this.turno.then(accion).then(() => { $("error-notas").hidden = true; });
    this.turno = actual.catch((error) => {
      console.error("No se pudo completar la operación de notas", error);
      $("error-notas").hidden = false;
    });
    return actual;
  }

  /** Carga las notas del libro que se va a abrir y devuelve sus marcas para dibujarlas. */
  async cargarLibro(libroId: string) {
    await this.cerrar();
    await this.escritas.preparadas(); // sin esto, una nota con tinta parecería vacía
    this.libroId = libroId;
    this.color = undefined; // cada libro tiene su paleta
    const notas = (await listarNotasDeLibro(libroId)).filter(n => !n.borrado);
    this.cajon.preparar($("titulo-libro").textContent ?? "", [], notas);
    return this.prepararMarcas(notas);
  }

  prepararCajon(titulo: string, notas = this.cajon.todas()) {
    this.cajon.preparar(titulo, this.lector.capitulos(), notas.map(n => this.lector.paraMapa(n)));
  }

  /** La espina del libro que se acaba de abrir de consulta (la historia lectora). */
  abrirEspina(salida: SalidaEspina) {
    this.cajon.abrirEspina(salida);
  }

  retrocederEspina() {
    return this.cajon.retrocederEspina();
  }

  /** Dónde está el pasaje de la nota abierta, para que ningún panel lo tape. */
  get pasajeAbierto() {
    return this.globo.hidden ? undefined : this.cfiTocado ?? this.abierta?.ancla?.cfi;
  }

  private prepararMarcas(notas: Nota[]) {
    this.marcadores.cargar(notas);
    this.notas.clear();
    const marcas = new Map<string, Marca>();
    for (const nota of notas) {
      // Una entrada de cuaderno recuerda su pasaje, pero no se dibuja en la página: ya está el subrayado.
      if (!nota.ancla || nota.tipo === "nota_capitulo" || nota.tipo === "marcador" || nota.tipo === "nota_libro") continue;
      this.notas.set(nota.id, nota);
      for (const cfi of tramosDe(nota)) {
        const actual = marcas.get(cfi);
        if (!actual || actual.estilo === "margen") marcas.set(cfi, marcaDe(nota, cfi));
      }
    }
    return Array.from(marcas.values());
  }

  get hayEditor() {
    return this.hojas.visible || !this.globo.hidden;
  }

  /** Refresca los trazos sin reabrir el libro ni desplazar la página. */
  async recibirCambios() {
    await this.enOrden(async () => {
      if (!this.libroId || this.hayEditor) return;
      const notas = (await listarNotasDeLibro(this.libroId)).filter(n => !n.borrado);
      this.prepararCajon($("titulo-libro").textContent ?? "", notas);
      const anteriores = new Set(Array.from(this.notas.values()).flatMap(tramosDe));
      const marcas = this.prepararMarcas(notas);
      this.actualizarPagina(this.lector.ubicacionActual());
      for (const marca of marcas) {
        anteriores.delete(marca.cfi);
        await this.lector.ponerMarca(marca);
      }
      for (const cfi of anteriores) await this.lector.quitarMarca(cfi);
    });
  }

  /** Oculta barra y globo (al volver a la biblioteca), guardando antes lo que se estuviera escribiendo. */
  async cerrar() {
    await this.enOrden(async () => {
      await this.cerrarEditores();
      this.lector.limpiarSeleccion();
      this.libroId = null;
      this.aviso.ocultar();
      this.cajon.preparar("", [], []);
      this.actualizarPagina();
    });
  }

  actualizarPagina(cfi?: string) {
    this.marcadores.actualizarPagina(this.libroId ? cfi : undefined);
    this.cajon.ubicar(this.lector.fraccionActual);
    const marcadores = document.querySelector<HTMLButtonElement>('.filtro-tipo[data-tipo="marcadores"]')!;
    marcadores.disabled = !cfi;
    $("lista-cajon").inert = !cfi;
    $<HTMLButtonElement>("btn-espina").disabled = !cfi;
  }

  private async marcarPagina() {
    if (!this.libroId) return;
    const pagina = this.lector.paginaActual();
    if (!pagina) return;
    const abierta = this.abierta?.id;
    await this.cerrarEditores();
    // Se consulta después de cerrar: ahí se guarda lo que se acabara de escribir en el marcador.
    const existente = this.marcadores.deEstaPagina;
    if (existente) {
      if (existente.id === abierta) return; // con su nota abierta, el toque solo la cierra
      // La copia en memoria puede ir por detrás de lo que llegó de otro dispositivo.
      const guardada = await cargarNota(existente.id);
      if (guardada && !guardada.borrado && !estaVacia(guardada, this.escritas.conTinta(guardada))) return this.mostrarGlobo(guardada);
      const borrada = await quitarNota(existente.id);
      this.marcadores.quitar(existente.id);
      if (borrada) this.avisarBorrado(borrada);
      return;
    }
    // Volver a marcar la página recién desmarcada es arrepentirse: vuelve el mismo marcador.
    const quitada = this.aviso.nota;
    if (quitada?.tipo === "marcador" && this.marcadores.esDeEstaPagina(quitada)) return this.deshacerBorrado(quitada);
    const nota = await marcarPagina(this.libroId, pagina.ancla, pagina.capitulo, await this.dispositivo);
    this.marcadores.recordar(nota, true);
  }

  /** Una nota que te encontró fuera del libro: se va a su pasaje con la nota abierta. */
  async encontrar(id: string) {
    await this.enOrden(async () => {
      await this.abrirFicha(id);
      this.desdeCajon = false; // no se vino del cajón: al cerrarla queda la página
    });
  }

  /** Se volvió de Las notas: deja abierta la nota de esa hoja. Devuelve false si ya no existe. */
  async mostrarEscrita(escrita: Escrita): Promise<boolean> {
    let encontrada = true;
    await this.enOrden(async () => {
      if (!this.libroId) return;
      // Se fue desde un pasaje a escribir en un cuaderno: el pasaje sigue abierto, y es donde se vuelve.
      if (!this.globo.hidden && this.notaActual && esSuHoja(escrita, this.notaActual)) return;
      const nota = this.cajon.todas().find(n => esDeLaNota(escrita, n));
      if (escrita.tipo === "general") {
        // Su nota no existe hasta que la hoja tenga algo escrito, pero el cuaderno sí.
        if (!$("hoja-cuaderno").hidden) return;
        await this.cerrarEditores();
        await this.hojas.abrirCuaderno(this.libroId, nota?.id);
      } else if (!nota && escrita.tipo === "capitulo" && this.cajon.todas().some(n => n.capituloCfi === escrita.cfi)) {
        // El cuaderno del capítulo existe aunque nadie haya tecleado nada en él.
        if (this.hojas.cfiAbierto !== escrita.cfi) await this.abrirCuadernoDeCapitulo(escrita.cfi!);
      } else if (!nota) encontrada = false;
      // Lo normal es que siga abierta tal como se dejó: no hay que mover nada.
      else if (this.abierta?.id !== nota.id && (escrita.tipo === "pasaje" || this.hojas.cfiAbierto !== escrita.cfi)) {
        await this.abrirFicha(nota.id);
        this.desdeCajon = false;
      }
    });
    return encontrada;
  }

  /**
   * Se tocó un enlace en Las notas, o se volvió de escribir junto a él: abre su pasaje. La entrada
   * puede estar borrada; su lugar del libro se conserva, y el enlace sigue en la hoja.
   */
  async mostrarEnlace(entrada: Nota) {
    await this.enOrden(async () => {
      if (!this.libroId || !entrada.ancla) return;
      const destino = cuadernoDeEntrada(entrada);
      const pasaje = this.cajon.obtener(pasajeDe(entrada) ?? "");
      const deEscribirla = this.escribiendo === entrada.id;
      this.escribiendo = undefined;
      // Lo normal es que siga abierto tal como se dejó: no hay que mover nada.
      if (pasaje && this.abierta?.id === pasaje.id && this.destino === destino) return;
      if (deEscribirla && this.hojas.visible) return; // se salió desde el cuaderno, y ahí se ve lo escrito
      await this.cerrarEditores();
      this.lector.limpiarSeleccion();
      const pagina = this.lector.ubicacionActual();
      if (!pagina || !marcadorEnPagina([entrada], pagina)) await this.lector.saltarA(entrada);
      if (pasaje) this.mostrarGlobo(pasaje, { destino: entrada.borrado ? undefined : destino });
    });
  }

  /** Del cuaderno, o de una hoja a mano, a su pasaje. Es un salto: no cuenta como lectura. */
  private seguirEnlace(id: string) {
    return this.enOrden(async () => {
      const entrada = this.cajon.obtener(id) ?? await cargarNota(id);
      if (!entrada?.ancla || entrada.libroId !== this.libroId) {
        avisarEscritas("Ese enlace ya no tiene su nota en MI lector.");
        return;
      }
      await this.cerrarEditores();
      this.lector.limpiarSeleccion();
      await this.lector.saltarA(entrada);
    });
  }

  /** Llegó tinta nueva: puede cambiar la esquina, el cajón y la ventana que esté abierta. */
  actualizarEscritas() {
    return this.enOrden(async () => {
      if (!this.libroId) return;
      this.actualizarPagina(this.lector.ubicacionActual());
      this.cajon.reconstruir();
      if (this.abierta && !this.globo.hidden) this.pintarDestino();
      await this.hojas.actualizarEscritas();
    });
  }

  // ---------- Dónde vive la nota (docs/cuadernos-enlazados.md) ----------

  /** Lo que hay en un destino para la nota abierta. Una entrada no existe hasta que tiene algo. */
  private notaEn(destino: Destino): Nota | undefined {
    if (!this.abierta || destino === "suelta") return this.abierta ?? undefined;
    // Si dos dispositivos crearon cada uno la suya, no se cambia de una a otra mientras se escribe.
    const mostrada = destino === this.destino && this.entradaId ? this.cajon.obtener(this.entradaId) : undefined;
    if (mostrada) return mostrada;
    return entradaDePasaje(this.cajon.todas(), this.abierta.id, destino);
  }

  private get notaActual() {
    return this.notaEn(this.destino);
  }

  private hayAlgo(destino: Destino) {
    const nota = this.notaEn(destino);
    return !!nota && !estaVacia(nota, this.escritas.conTinta(nota));
  }

  /** Lo ya escrito manda. En una nota en blanco se propone el último sitio usado en este libro. */
  private destinoInicial(nota: Nota): Destino {
    if (!puedeIrACuaderno(nota)) return "suelta";
    const guardado = localStorage.getItem(CLAVE_DESTINO + nota.libroId) as Destino;
    const ultimo = DESTINOS.includes(guardado) ? guardado : "suelta";
    const conAlgo = DESTINOS.filter(d => this.hayAlgo(d));
    return !conAlgo.length || conAlgo.includes(ultimo) ? ultimo : conAlgo[0];
  }

  private recordarDestino() {
    if (this.abierta) localStorage.setItem(CLAVE_DESTINO + this.abierta.libroId, this.destino);
  }

  private lugar(cuaderno: Cuaderno, pasaje: Nota): Lugar {
    return { pasaje, cuaderno, capitulo: this.lector.capituloDe(pasaje.ancla!.cfi) ?? undefined };
  }

  /** Los tres destinos, el lápiz y lo escrito a mano en el que está elegido. No toca el texto. */
  private pintarDestino() {
    const { abierta, destino } = this;
    if (!abierta) return;
    const grupo = $("destinos-nota");
    grupo.hidden = !puedeIrACuaderno(abierta);
    grupo.querySelectorAll<HTMLElement>("[data-destino]").forEach(boton => {
      const suyo = boton.dataset.destino as Destino;
      const conNota = this.hayAlgo(suyo);
      boton.setAttribute("aria-pressed", String(suyo === destino));
      boton.toggleAttribute("data-con-nota", conNota);
      boton.setAttribute("aria-label", boton.textContent + (conNota ? ", con nota" : ""));
    });
    const actual = this.notaActual;
    this.entradaId = destino === "suelta" ? undefined : actual?.id;
    const ver = $("btn-ver-cuaderno");
    ver.hidden = destino === "suelta" || !actual;
    ver.textContent = destino === "suelta" ? "" : VER_CUADERNO[destino];
    // Sin entrada todavía no hay nada que ver, pero el lápiz ya dice adónde va.
    this.hojaGlobo.mostrar(actual, ROTULO_LAPIZ[destino]);
    this.globo.toggleAttribute("data-tinta", !!actual && this.escritas.conTinta(actual));
    this.globo.dataset.destino = destino;
    $("btn-borrar-nota").textContent = abierta.tipo === "marcador" ? "Quitar marcador" :
      destino !== "suelta" && actual ? "Borrar entrada" : "Borrar";
  }

  /**
   * Un toque en otro destino se lleva allí el texto. Si aquí hay tinta, o allí ya hay algo escrito,
   * no se muda nada: solo se pasa a ver y escribir en el otro.
   */
  private async elegirDestino(destino: Destino) {
    if (!this.abierta || destino === this.destino) return;
    const editor = $<HTMLTextAreaElement>("editor-nota");
    await this.guardarGlobo();
    const pasaje = this.abierta;
    const guardado = this.notaActual?.contenido ?? "";
    const cuaderno = destino !== "suelta" ? destino : this.destino as Cuaderno;
    const cambiadas = await mudarNota({ ...this.lugar(cuaderno, pasaje), de: this.destino, a: destino },
      nota => this.escritas.puedeTenerTinta(nota), await this.dispositivo);
    this.incorporar(cambiadas);
    const mudado = cambiadas.find(n => n.id === pasaje.id);
    if (mudado) this.recordarPasaje(mudado);

    // Lo que se tecleó mientras se guardaba está solo en el editor: no se puede repintar sin más.
    let tecleado = this.editando && editor.value.trim() !== guardado;
    if (tecleado && guardado && !cambiadas.length) {
      // El texto se quedó donde estaba, y esas letras son parte de él.
      await this.guardarTodo();
      tecleado = false;
    }
    this.destino = destino;
    this.entradaId = undefined;
    if (cambiadas.length) this.recordarDestino();
    if (!tecleado) return this.mostrarNotaActual(this.editando && document.activeElement === editor);
    // Se tocó el destino y se empezó a escribir: es para allí, sin perder lo que ya hubiera.
    const alli = this.notaActual?.contenido;
    if (alli && !cambiadas.length) editor.value = alli + "\n\n" + editor.value;
    this.pintarDestino();
    await this.guardarGlobo();
  }

  // El aviso de lo guardado puede llegar al cajón un instante después de que la operación termine, y
  // la ventana busca en él lo que tiene que enseñar.
  private incorporar(notas: readonly Nota[]) {
    for (const nota of notas) this.cajon.cambiar(this.lector.paraMapa(nota));
  }

  private async crearEntrada(cuaderno: Cuaderno, pasaje: Nota, contenido: string) {
    const entrada = await anotarEnCuaderno(this.lugar(cuaderno, pasaje), contenido, await this.dispositivo);
    this.incorporar([entrada]);
    return entrada;
  }

  private recordarPasaje(nota: Nota) {
    this.notas.set(nota.id, nota);
    if (this.abierta?.id === nota.id) this.abierta = nota;
  }

  private mostrarNotaActual(foco: boolean) {
    this.limpiarAviso();
    this.pintarDestino();
    const contenido = this.notaActual?.contenido;
    if (foco || !contenido) this.abrirEditor(foco);
    else this.mostrarTexto(contenido);
  }

  private async verEnCuaderno() {
    const entrada = this.destino === "suelta" ? undefined : this.notaActual;
    if (!entrada || !this.libroId) return;
    await this.cerrarEditores();
    if (entrada.capituloCfi) await this.abrirCuadernoDeCapitulo(entrada.capituloCfi, entrada);
    else await this.hojas.abrirCuaderno(this.libroId, entrada.id);
  }

  /** La hoja de un capítulo se cierra sola al salir de él: si no es el que se ve, primero se va allí. */
  private async abrirCuadernoDeCapitulo(cfi: string, entrada?: Nota) {
    if (!this.libroId) return;
    await this.cerrarEditores();
    if (this.lector.capituloActual()?.cfi !== cfi) await this.lector.saltarAUbicacion(entrada?.ancla?.cfi ?? cfi);
    const capitulo = this.lector.capituloDe(cfi);
    if (capitulo) await this.hojas.abrirCapitulo(this.libroId, capitulo, undefined, entrada?.id);
  }

  private async escribirAbierta() {
    const nota = this.abierta;
    if (!nota) return;
    await this.guardarGlobo();
    const cita = nota.ancla?.cita;
    const { destino } = this;
    let abierta: boolean;
    if (destino === "suelta") {
      const siFalta = nota.tipo === "marcador" ? ubicacionMarcador(nota) : "Nota";
      abierta = await this.escribirAMano(async () => nota, { nombre: etiqueta(cita, 60, siFalta), cita });
    } else {
      // La entrada se guarda antes de salir: Android puede cerrar MI lector mientras se escribe, y
      // el enlace de la hoja necesita saber adónde volver.
      abierta = await this.escribirEnCuaderno(destino, nota.ancla!.cfi, cita, () => this.crearEntrada(destino, nota, ""));
      this.pintarDestino();
    }
    if (abierta && puedeIrACuaderno(nota)) this.recordarDestino();
  }

  private async escribirEnCuaderno(cuaderno: Cuaderno, cfi: string, cita: string | undefined, entrada: () => Promise<Nota>) {
    const capitulo = cuaderno === "capitulo" ? this.lector.capituloDe(cfi) : null;
    const nombre = capitulo ? nombreDelCapitulo(capitulo) : NOMBRE_CUADERNO;
    return this.escribirAMano(async () => {
      const nota = await entrada();
      this.escribiendo = nota.id;
      return nota;
    }, { nombre, enlaceTexto: cita || "Pasaje" });
  }

  /**
   * Una nota a mano que no sale de ningún pasaje: lleva el lugar del libro donde se va leyendo, para
   * que tenga sitio en la espina y no se confunda con la nota anterior de la hoja.
   */
  private async escribirNueva(capituloCfi?: string): Promise<boolean> {
    if (!this.libroId) return true;
    if (await this.escritas.comprobar(true) === "sin-enlaces") return false;
    const pagina = this.lector.paginaActual();
    // El cuaderno de un capítulo solo se abre en él: la página que se ve es suya.
    const lugar = capituloCfi && pagina ? { ...pagina.ancla, capitulo: pagina.capitulo } : this.lector.lugarDeLectura();
    if (!lugar) throw new Error("No se encontró por dónde va la lectura.");
    const entrada = crearEntradaDeLugar({
      libroId: this.libroId, dispositivoId: await this.dispositivo, lugar, capitulo: lugar.capitulo, capituloCfi,
    });
    await this.escribirEnCuaderno(cuadernoDeEntrada(entrada), lugar.cfi, nombreDeLugar(entrada), async () => {
      await guardarNota(entrada);
      return entrada;
    });
    return true;
  }

  /** Devuelve si se abrió Las notas. */
  private async escribirAMano(nota: () => Promise<Nota>, { nombre, cita, enlaceTexto }: { nombre: string; cita?: string; enlaceTexto?: string }) {
    // Primero se comprueba: si no se puede escribir, no debe quedar una nota en blanco.
    let estado = await this.escritas.comprobar(!!enlaceTexto);
    if (estado === "lista") estado = await this.escritas.abrir(await nota(), {
      libro: etiqueta($("titulo-libro").textContent ?? "", 200, "Libro"), nombre,
      cita, ...(enlaceTexto && { enlaceTexto, enlaceLetra: letraEnUso() }),
    });
    if (estado !== "lista") avisarEscritas(EXPLICACION[estado]);
    return estado === "lista";
  }

  /** `destino`: si está escrita en varios sitios, el que se quiere ver. */
  private async abrirFicha(id: string, destino?: Destino) {
    const nota = this.cajon.obtener(id);
    if (!nota || !this.libroId || $<HTMLButtonElement>("btn-cajon-capitulo").disabled) return;
    await this.cerrarEditores();
    this.lector.limpiarSeleccion();
    if (nota.tipo === "nota_libro") {
      if (nota.capituloCfi) await this.abrirCuadernoDeCapitulo(nota.capituloCfi, nota);
      else await this.hojas.abrirCuaderno(this.libroId, id);
      this.desdeCajon = true;
      return;
    }
    await this.lector.saltarA(nota);
    if (nota.tipo === "nota_capitulo") {
      const actual = this.lector.capituloActual();
      if (actual) await this.hojas.abrirCapitulo(this.libroId, actual, nota);
    } else {
      this.mostrarGlobo(nota, { destino });
    }
    this.desdeCajon = true;
  }

  // ---------- Selección y barra ----------

  /** La llama el lector cada vez que cambia la selección de texto. */
  alSeleccionar(seleccion: Seleccion | null) {
    return this.enOrden(() => this.mostrarSeleccion(seleccion));
  }

  private ubicarBarra() {
    $("btn-continuar-seleccion").hidden = !this.lector.puedeContinuarSeleccion;
    this.barra.classList.toggle("arriba", this.lector.seleccionEnMitadInferior());
  }

  private async mostrarSeleccion(seleccion: Seleccion | null) {
    if (!seleccion || !this.libroId) {
      this.seleccion = null;
      this.barra.hidden = true;
      return;
    }
    this.ubicarBarra();
    // Mover una manija no debe reconstruir los botones ni volver a leer IndexedDB.
    if (this.seleccion) {
      this.seleccion = seleccion;
      return;
    }
    await this.cerrarEditores();
    this.seleccion = seleccion;
    this.barra.classList.remove("mas");
    await this.pintarColores($("colores-seleccion"), (color) => this.elegirColor(color));
    // Elegir un estilo no subraya todavía: marca cuál se usará con el próximo color.
    const pintarEstilo = () =>
      this.pintarEstilos($("estilos-seleccion"), this.estilo, (estilo) => {
        const conTeclado = this.barra.contains(document.activeElement);
        this.estilo = estilo;
        pintarEstilo();
        if (this.barra.classList.contains("mas")) {
          this.barra.classList.remove("mas");
          if (conTeclado) $("colores-seleccion").querySelector("button")?.focus({ preventScroll: true });
        }
      });
    pintarEstilo();
    this.barra.hidden = false;
  }

  private elegirColor(color: string) {
    this.color = color;
    void this.enOrden(async () => { await this.subrayarCon(color); });
  }

  private async anotarMargen() {
    if (!this.seleccion || !this.libroId) return;
    const nota = await anotarMargen(this.libroId, this.seleccion(), await this.dispositivo);
    await this.marcar(nota);
    this.mostrarGlobo(nota, { foco: true });
  }

  private async subrayarCon(color: string): Promise<Nota | undefined> {
    if (!this.seleccion || !this.libroId) return;
    const nota = await subrayar(this.libroId, this.seleccion(), color, this.estilo, await this.dispositivo);
    await this.marcar(nota);
    return nota;
  }

  private async marcar(nota: Nota) {
    this.notas.set(nota.id, nota);
    await this.actualizarMarcas(nota);
    this.seleccion = null;
    this.lector.limpiarSeleccion();
    this.barra.hidden = true;
  }

  private enPasaje(cfi: string) {
    return Array.from(this.notas.values()).filter((n) => tramosDe(n).includes(cfi))
      .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id));
  }

  private async actualizarMarcas(nota: Nota) {
    for (const cfi of tramosDe(nota)) {
      const notas = this.enPasaje(cfi);
      const visible = notas.find((n) => n.color) ?? notas[0];
      if (visible) await this.lector.ponerMarca(marcaDe(visible, cfi));
      else await this.lector.quitarMarca(cfi);
    }
  }

  // «Nota»: subraya con el último color elegido y abre el editor directamente.
  private async subrayarConNota() {
    if (!this.libroId) return;
    const [primero] = await paletaDe(this.libroId);
    const nota = await this.subrayarCon(this.color ?? ultimoColor(this.notas.values()) ?? primero);
    if (nota) this.mostrarGlobo(nota, { foco: true }); // nota nueva: a escribir directamente
  }

  // ---------- Globo de una nota ----------

  /** La llama el lector al tocar un subrayado. */
  alTocarMarca(cfi: string) {
    return this.enOrden(async () => {
      if (!this.libroId) return;
      await this.cerrarEditores();
      const [nota] = this.enPasaje(cfi);
      this.cfiTocado = cfi;
      if (nota) this.mostrarGlobo(nota);
    });
  }

  private async siguienteNota() {
    if (!this.abierta) return;
    await this.guardarTodo();
    const notas = this.enPasaje(this.cfiTocado ?? this.abierta.ancla!.cfi);
    const indice = notas.findIndex((n) => n.id === this.abierta?.id);
    this.mostrarGlobo(notas[(indice + 1) % notas.length]);
  }

  // Sin texto, el globo abre directamente el editor; con texto, lo muestra con formato
  // y basta tocarlo para editarlo.
  private mostrarGlobo(nota: Nota, opciones: { foco?: boolean; destino?: Destino } = {}) {
    this.abierta = nota;
    this.entradaId = undefined;
    this.destino = opciones.destino ?? this.destinoInicial(nota);
    this.barra.hidden = true;
    const marcador = nota.tipo === "marcador";
    $("globo-cita").textContent = marcador ? ubicacionMarcador(nota) : nota.ancla?.cita ?? "";
    this.globo.setAttribute("aria-label", marcador ? "Marcador de página" : "Nota");
    $<HTMLTextAreaElement>("editor-nota").placeholder = marcador ? "Nota opcional del marcador…" : "Escribe tu nota… se guarda sola";
    this.globo.dataset.tipo = nota.tipo;
    this.globo.classList.toggle("de-claude", nota.autor === "claude");
    const grupo = marcador ? [nota] : this.enPasaje(this.cfiTocado ?? nota.ancla!.cfi);
    this.globo.toggleAttribute("data-varias", grupo.length > 1);
    $("globo-navegacion").hidden = grupo.length < 2;
    $("globo-contador").textContent = `${grupo.findIndex((n) => n.id === nota.id) + 1} de ${grupo.length}`;
    this.pintarAspecto(nota);
    this.globo.toggleAttribute("data-sin-color", !nota.color);
    abrirHoja(this.globo);
    this.mostrarNotaActual(Boolean(opciones.foco));
  }

  /** El color y el estilo de la nota en su ficha: la cita, los tampones y los botones de estilo. */
  private pintarAspecto(nota: Nota) {
    this.globo.style.setProperty("--color-nota", nota.color ?? "");
    if (!nota.color) return $("estilos-globo").replaceChildren();
    void this.pintarColores($("colores-globo"), (color) => this.cambiarAbierta({ color }), nota.color);
    this.pintarEstilos($("estilos-globo"), nota.estilo ?? "fondo", (estilo) => this.cambiarAbierta({ estilo }));
  }

  // Muestra la nota ya formateada. Breve: globo; larga (más de ~280 caracteres o varios párrafos): ficha.
  private mostrarTexto(contenido: string) {
    const caja = $("globo-contenido");
    caja.innerHTML = markdownAHtml(contenido);
    caja.hidden = false;
    $("edicion-nota").hidden = true;
    this.globo.classList.toggle("larga", esLarga(contenido));
  }

  private abrirEditor(foco: boolean) {
    const editor = $<HTMLTextAreaElement>("editor-nota");
    editor.value = this.notaActual?.contenido ?? "";
    $("globo-contenido").hidden = true;
    $("edicion-nota").hidden = false;
    this.globo.classList.toggle("larga", esLarga(editor.value));
    if (foco) editor.focus();
  }

  private get editando(): boolean {
    return !this.globo.hidden && !$("edicion-nota").hidden;
  }

  /**
   * Guarda ya lo que se esté escribiendo, si cambió. La llaman el temporizador de escritura,
   * cerrar el globo, cambiar color o estilo, y main.ts al pasar de página.
   */
  async guardarPendiente(): Promise<void> {
    await this.enOrden(async () => {
      if (this.hojas.visible) await this.hojas.alMoverse(this.lector.capituloActual());
      else await this.guardarGlobo();
    });
  }

  /** Antes de cerrar la nota o de enseñar otra. */
  private guardarTodo() {
    return guardarHastaElFinal($<HTMLTextAreaElement>("editor-nota"), () => this.guardarGlobo());
  }

  private async guardarGlobo() {
    clearTimeout(this.pendiente);
    this.pendiente = undefined;
    if (!this.abierta || !this.editando) return;
    const editor = $<HTMLTextAreaElement>("editor-nota");
    const contenido = editor.value.trim();
    const { destino, notaActual } = this;
    if (contenido === (notaActual?.contenido ?? "")) return;
    if (destino !== "suelta" && !notaActual) {
      // La primera letra crea la entrada: elegir un cuaderno y no escribir no deja nada en él.
      await this.crearEntrada(destino, this.abierta, contenido);
      this.pintarDestino();
    } else {
      // Si queda vacía, se guarda vacía: el subrayado sigue, solo que sin nota.
      const editada = await cambiarNota(notaActual!.id, { contenido });
      if (editada.tipo === "marcador") {
        this.marcadores.recordar(editada);
        if (this.abierta?.id === editada.id) this.abierta = editada;
      } else if (destino === "suelta") this.recordarPasaje(editada);
      if (destino === "suelta") this.globo.classList.toggle("de-claude", editada.autor === "claude");
      this.pintarDestino();
    }
    if (puedeIrACuaderno(this.abierta)) this.recordarDestino();
    this.globo.classList.toggle("larga", esLarga(contenido));
    // Puede haber llegado otra tecla mientras IndexedDB escribía la versión anterior.
    if (editor.value.trim() === contenido) this.avisarGuardada();
  }

  private limpiarAviso() {
    clearTimeout(this.avisoGuardada);
    delete this.globo.dataset.estado;
  }

  // Señal discreta de que se guardó: el diseño la muestra con #globo-nota[data-estado="guardada"].
  private avisarGuardada() {
    clearTimeout(this.avisoGuardada);
    this.globo.dataset.estado = "guardada";
    this.avisoGuardada = setTimeout(() => delete this.globo.dataset.estado, 1500);
  }

  // Tocar la página y «Aa» comparten la cola del editor para no perder la última tecla.
  cerrarHojas() {
    return this.enOrden(() => this.cerrarEditores());
  }

  /** ✕, Esc y Atrás cierran solo lo último: si se vino del cajón, se regresa a él. */
  cerrarUna() {
    this.cerrando = true;
    const cierre = this.enOrden(async () => {
      const volver = this.desdeCajon && !this.cajon.visible;
      await this.cerrarEditores();
      if (volver && this.libroId) this.cajon.reabrir();
    });
    this.ultimoCierre = cierre;
    // Solo el último de varios cierres seguidos da por terminado el trabajo.
    const terminar = () => { if (this.ultimoCierre === cierre) this.cerrando = false; };
    return cierre.then(terminar, terminar);
  }

  private async cerrarEditores() {
    await this.guardarTodo();
    await this.hojas.cerrar();
    this.cajon.alCerrar();
    this.marcadores.cerrar();
    this.seleccion = null;
    this.barra.hidden = true;
    this.abierta = null;
    this.destino = "suelta";
    this.entradaId = undefined;
    this.hojaGlobo.vaciar();
    this.cfiTocado = undefined;
    this.desdeCajon = false;
    cerrarHoja();
    $("edicion-nota").hidden = true;
  }

  private cambiarAbierta(cambios: { color?: string; estilo?: EstiloMarca }) {
    void this.enOrden(async () => {
      if (!this.abierta?.color) return;
      if (cambios.color) this.color = cambios.color;
      await this.guardarGlobo();
      const editada = await cambiarNota(this.abierta.id, cambios);
      this.notas.set(editada.id, editada);
      this.abierta = editada;
      // Solo cambia el aspecto. Volver a abrir la ficha borraría lo que se escribió mientras se guardaba.
      this.pintarAspecto(editada);
      await this.actualizarMarcas(editada);
    });
  }

  private async borrarAbierta() {
    // Las últimas letras pueden no estar guardadas todavía, y «Deshacer» debe devolverlas también.
    // Si se acaba de vaciar el texto, mejor recuperar lo que había.
    if ($<HTMLTextAreaElement>("editor-nota").value.trim()) await this.guardarTodo();
    const entrada = this.destino === "suelta" ? undefined : this.notaActual;
    if (entrada) {
      // Se borra lo que se está viendo. El subrayado se queda en el libro.
      const borrada = await quitarNota(entrada.id);
      this.abierta = null; // si no, cerrar guardaría otra vez el texto que se acaba de borrar
      await this.cerrarEditores();
      if (borrada) this.avisarBorrado(borrada);
      return;
    }
    const nota = this.abierta;
    if (!nota) return;
    const borrada = await quitarNota(nota.id);
    this.abierta = null;
    if (nota.tipo === "marcador") this.marcadores.quitar(nota.id);
    else {
      this.notas.delete(nota.id);
      await this.actualizarMarcas(nota);
    }
    await this.cerrarEditores();
    if (borrada) this.avisarBorrado(borrada);
  }

  private avisarBorrado(nota: Nota) {
    this.marcadores.cerrar(); // «Añadir nota» ocupa el mismo sitio
    this.aviso.mostrar(nota, this.escritas.conTinta(nota));
  }

  // Devuelve la nota a su lugar sin mover la página ni abrir nada. El cajón se entera solo,
  // por alGuardarCambio. Si guardar falla, el aviso sigue ahí para volver a intentarlo.
  private async deshacerBorrado(borrada: Nota) {
    if (this.aviso.nota?.id !== borrada.id) return; // un segundo toque ya no tiene nada que deshacer
    const nota = await recuperarNota(borrada.id);
    this.aviso.ocultar();
    if (nota.libroId !== this.libroId) return;
    if (nota.tipo === "marcador") this.marcadores.recordar(nota);
    else if (nota.tipo === "nota_libro" || nota.tipo === "nota_capitulo") this.hojas.reponer(nota);
    else {
      this.notas.set(nota.id, nota);
      await this.actualizarMarcas(nota);
    }
  }

  // ---------- Piezas compartidas ----------

  // Botones con los 5 colores de la paleta del libro.
  private async pintarColores(contenedor: HTMLElement, alElegir: (color: string) => void, actual?: string) {
    const colores = await paletaDe(this.libroId!);
    contenedor.replaceChildren(
      ...colores.map((color) => {
        const boton = document.createElement("button");
        boton.className = "color-paleta";
        boton.dataset.color = color;
        boton.style.setProperty("--color", color);
        boton.setAttribute("aria-label", `Color ${color}`);
        if (actual && actual.toLowerCase() === color) boton.setAttribute("aria-pressed", "true");
        boton.addEventListener("click", () => alElegir(color));
        return boton;
      }),
    );
  }

  // Tres botones de estilo de marca; el actual queda marcado.
  private pintarEstilos(contenedor: HTMLElement, actual: EstiloMarca, alElegir: (estilo: EstiloMarca) => void) {
    contenedor.replaceChildren(
      ...ESTILOS.map(({ estilo, nombre }) => {
        const boton = document.createElement("button");
        boton.className = `estilo-marca estilo-${estilo}`;
        boton.dataset.estilo = estilo;
        boton.textContent = nombre;
        boton.setAttribute("aria-pressed", String(estilo === actual));
        boton.addEventListener("click", () => alElegir(estilo));
        return boton;
      }),
    );
  }
}

// Cada documento dibuja su parte. El punto del margen solo se dibuja al inicio.
function tramosDe(nota: Nota): string[] {
  const ancla = nota.ancla!;
  return nota.color && ancla.continuaciones ? [ancla.cfi, ...ancla.continuaciones] : [ancla.cfi];
}

function marcaDe(nota: Nota, cfi: string): Marca {
  return nota.color ? { cfi, color: nota.color, estilo: nota.estilo ?? "fondo" } : { cfi, estilo: "margen" };
}

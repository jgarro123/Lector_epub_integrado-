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
import { esDeLaNota, etiqueta, type Escrita } from "./core/escritas";
import type { Escritas } from "./escritas";
import { avisarEscritas, HojaEscrita } from "./hoja-escrita";
import { EXPLICACION } from "./las-notas";
import { markdownAHtml } from "./markdown";
import { anotarMargen, cambiarNota, marcarPagina, paletaDe, quitarNota, recuperarNota, subrayar } from "./notas";
import { cargarNota, listarNotasDeLibro } from "./almacen";
import { AvisoDeshacer } from "./aviso-deshacer";
import { alGuardarCambio } from "./cola-sync";
import { CajonLibro } from "./cajon-libro";
import { HojasNotas } from "./hojas-notas";
import { abrirHoja, cerrarHoja } from "./hojas";
import { Marcadores, ubicacionMarcador } from "./marcadores";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// Cuánto se espera tras la última tecla para guardar (lo bastante para no guardar a cada letra).
export const ESPERA_GUARDADO_MS = 600;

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
    this.hojas = new HojasNotas(dispositivo, (accion) => this.enOrden(accion), nota => this.avisarBorrado(nota),
      escritas, (nota, nombre, cita) => this.escribirAMano(nota, nombre, cita));
    this.hojaGlobo = new HojaEscrita(escritas, () => void this.enOrden(() => this.escribirAbierta()));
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
      id => void this.enOrden(() => this.abrirFicha(id)),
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
      if (!nota.ancla || nota.tipo === "nota_capitulo" || nota.tipo === "marcador") continue;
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
      const nota = this.cajon.todas().find(n => esDeLaNota(escrita, n));
      if (escrita.tipo === "general") {
        // Su nota no existe hasta que la hoja tenga algo escrito, pero el cuaderno sí.
        if (!$("hoja-cuaderno").hidden) return;
        await this.cerrarEditores();
        await this.hojas.abrirCuaderno(this.libroId, nota?.id);
      } else if (!nota) encontrada = false;
      // Lo normal es que siga abierta tal como se dejó: no hay que mover nada.
      else if (this.abierta?.id !== nota.id && (escrita.tipo === "pasaje" || this.hojas.cfiAbierto !== escrita.cfi)) {
        await this.abrirFicha(nota.id);
        this.desdeCajon = false;
      }
    });
    return encontrada;
  }

  /** Llegó tinta nueva: puede cambiar la esquina, el cajón y la ventana que esté abierta. */
  actualizarEscritas() {
    return this.enOrden(async () => {
      if (!this.libroId) return;
      this.actualizarPagina(this.lector.ubicacionActual());
      this.cajon.reconstruir();
      if (this.abierta && !this.globo.hidden) this.mostrarHojaEscrita(this.abierta);
      await this.hojas.actualizarEscritas();
    });
  }

  private mostrarHojaEscrita(nota: Nota) {
    this.hojaGlobo.mostrar(nota);
    this.globo.toggleAttribute("data-tinta", this.escritas.conTinta(nota));
  }

  private async escribirAbierta() {
    const nota = this.abierta;
    if (!nota) return;
    await this.guardarGlobo();
    const cita = nota.ancla?.cita;
    const siFalta = nota.tipo === "marcador" ? ubicacionMarcador(nota) : "Nota";
    await this.escribirAMano(async () => nota, etiqueta(cita, 60, siFalta), cita);
  }

  private async escribirAMano(nota: () => Promise<Nota>, nombre: string, cita?: string) {
    // Primero se comprueba: si no se puede escribir, no debe quedar una nota en blanco.
    let estado = await this.escritas.comprobar();
    if (estado === "lista") estado = await this.escritas.abrir(await nota(), {
      libro: etiqueta($("titulo-libro").textContent ?? "", 200, "Libro"), nombre,
      cita: etiqueta(cita, 300, "") || undefined,
    });
    if (estado !== "lista") avisarEscritas(EXPLICACION[estado]);
  }

  private async abrirFicha(id: string) {
    const nota = this.cajon.obtener(id);
    if (!nota || !this.libroId || $<HTMLButtonElement>("btn-cajon-capitulo").disabled) return;
    await this.cerrarEditores();
    this.lector.limpiarSeleccion();
    if (nota.tipo === "nota_libro") {
      await this.hojas.abrirCuaderno(this.libroId, id);
      this.desdeCajon = true;
      return;
    }
    await this.lector.saltarA(nota);
    if (nota.tipo === "nota_capitulo") {
      const actual = this.lector.capituloActual();
      if (actual) await this.hojas.abrirCapitulo(this.libroId, actual, nota);
    } else {
      this.mostrarGlobo(nota);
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
    await this.guardarGlobo();
    const notas = this.enPasaje(this.cfiTocado ?? this.abierta.ancla!.cfi);
    const indice = notas.findIndex((n) => n.id === this.abierta?.id);
    this.mostrarGlobo(notas[(indice + 1) % notas.length]);
  }

  // Sin texto, el globo abre directamente el editor; con texto, lo muestra con formato
  // y basta tocarlo para editarlo.
  private mostrarGlobo(nota: Nota, opciones: { foco?: boolean } = {}) {
    this.limpiarAviso();
    this.abierta = nota;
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
    $("btn-borrar-nota").textContent = marcador ? "Quitar marcador" : "Borrar";
    this.mostrarHojaEscrita(nota);
    abrirHoja(this.globo);
    if (opciones.foco || !nota.contenido) this.abrirEditor(Boolean(opciones.foco));
    else this.mostrarTexto(nota.contenido);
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
    editor.value = this.abierta?.contenido ?? "";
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

  private async guardarGlobo() {
    clearTimeout(this.pendiente);
    this.pendiente = undefined;
    if (!this.abierta || !this.editando) return;
    const editor = $<HTMLTextAreaElement>("editor-nota");
    const contenido = editor.value.trim();
    if (contenido === this.abierta.contenido) return;
    // Si queda vacía, se guarda vacía: el subrayado sigue, solo que sin nota.
    const editada = await cambiarNota(this.abierta.id, { contenido });
    if (editada.tipo === "marcador") this.marcadores.recordar(editada);
    else this.notas.set(editada.id, editada);
    this.globo.classList.toggle("de-claude", editada.autor === "claude");
    if (this.abierta?.id === editada.id) this.abierta = editada;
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
    await this.guardarGlobo();
    await this.hojas.cerrar();
    this.cajon.alCerrar();
    this.marcadores.cerrar();
    this.seleccion = null;
    this.barra.hidden = true;
    this.abierta = null;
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
    if ($<HTMLTextAreaElement>("editor-nota").value.trim()) await this.guardarGlobo();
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

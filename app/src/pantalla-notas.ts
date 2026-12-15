// La barra de selección y el globo de cada pasaje. Las otras dos hojas (capítulo y
// cuaderno) comparten su turno de escritura para guardar antes de cambiar de editor.
//
// La nota se guarda SOLA, sin botón (§8.3): poco después de dejar de escribir, y también al
// cerrar el globo, al cambiar color o estilo, al pasar de página o al volver a la biblioteca.
//
// El aspecto final lo define el diseño (docs/diseno.md); aquí el marcado es semántico.
import type { Lector, Marca, Seleccion } from "./lector";
import type { EstiloMarca, Nota } from "./core/notas";
import { esLarga } from "./core/notas";
import { markdownAHtml } from "./markdown";
import { anotarMargen, cambiarNota, notasDe, paletaDe, quitarNota, subrayar } from "./notas";
import { confirmarBorrado, HojasNotas } from "./hojas-notas";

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
  private abierta: Nota | null = null; // nota que muestra el globo
  private pendiente: ReturnType<typeof setTimeout> | undefined; // guardado programado
  private avisoGuardada: ReturnType<typeof setTimeout> | undefined;
  private turno: Promise<void> = Promise.resolve();
  private hojas: HojasNotas;
  private reiniciarBorrar: () => void;

  private barra = $("barra-seleccion");
  private globo = $("globo-nota");
  private cerrarMenu = montarMenuNotas();

  constructor(
    private lector: Lector,
    private dispositivo: Promise<string>,
  ) {
    this.hojas = new HojasNotas(dispositivo, (accion) => this.enOrden(accion));
    $("btn-nota-seleccion").onclick = () => void this.enOrden(() => this.subrayarConNota());
    $("btn-margen-seleccion").onclick = () => void this.enOrden(() => this.anotarMargen());
    $("btn-nota-siguiente").onclick = () => void this.enOrden(() => this.siguienteNota());
    $("btn-nota-capitulo").onclick = () => void this.enOrden(() => this.abrirHoja("capitulo"));
    $("btn-cuaderno").onclick = () => void this.enOrden(() => this.abrirHoja("cuaderno"));
    $("btn-nueva-entrada").onclick = () => void this.enOrden(async () => {
      if (this.libroId) await this.hojas.agregarEntrada(this.libroId);
    });
    for (const id of ["btn-cerrar-capitulo", "btn-cerrar-cuaderno", "btn-aa"]) {
      $(id).addEventListener("click", () => void this.enOrden(() => this.cerrarEditores()));
    }
    $<HTMLInputElement>("color-amplio-seleccion").addEventListener("change", (e) =>
      this.elegirColor((e.target as HTMLInputElement).value),
    );
    $<HTMLInputElement>("color-amplio-globo").addEventListener("change", (e) =>
      this.cambiarAbierta({ color: (e.target as HTMLInputElement).value }),
    );
    // Tocar el texto de una nota lo vuelve editable.
    $("globo-contenido").addEventListener("click", () => this.abrirEditor(true));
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
    $("btn-cerrar-globo").onclick = () => void this.enOrden(() => this.cerrarEditores());
    this.reiniciarBorrar = confirmarBorrado($("btn-borrar-nota"), () => void this.enOrden(() => this.borrarAbierta()));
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
    this.libroId = libroId;
    const notas = await notasDe(libroId);
    this.notas.clear();
    const marcas = new Map<string, Marca>();
    for (const nota of notas) {
      if (!nota.ancla || nota.tipo === "nota_capitulo") continue;
      this.notas.set(nota.id, nota);
      const cfi = nota.ancla.cfi;
      const actual = marcas.get(cfi);
      if (!actual || actual.estilo === "margen") marcas.set(cfi, marcaDe(nota));
    }
    return Array.from(marcas.values());
  }

  /** Oculta barra y globo (al volver a la biblioteca), guardando antes lo que se estuviera escribiendo. */
  async cerrar() {
    this.cerrarMenu();
    await this.enOrden(async () => {
      await this.cerrarEditores();
      this.libroId = null;
      $("panel-pagina").hidden = true;
    });
  }

  private async abrirHoja(tipo: "capitulo" | "cuaderno") {
    if (!this.libroId) return;
    const abierta = !$(`hoja-${tipo}`).hidden;
    await this.cerrarEditores();
    if (abierta) return;
    $("panel-pagina").hidden = true;
    this.lector.limpiarSeleccion();
    if (tipo === "cuaderno") return this.hojas.abrirCuaderno(this.libroId);
    const actual = this.lector.capituloActual();
    if (actual) await this.hojas.abrirCapitulo(this.libroId, actual);
  }

  // ---------- Selección y barra ----------

  /** La llama el lector cada vez que cambia la selección de texto. */
  alSeleccionar(seleccion: Seleccion | null) {
    return this.enOrden(() => this.mostrarSeleccion(seleccion));
  }

  private async mostrarSeleccion(seleccion: Seleccion | null) {
    if (!seleccion || !this.libroId) {
      this.seleccion = null;
      this.barra.hidden = true;
      return;
    }
    await this.cerrarEditores();
    $("panel-pagina").hidden = true;
    this.seleccion = seleccion;
    await this.pintarColores($("colores-seleccion"), (color) => this.elegirColor(color));
    // Elegir un estilo no subraya todavía: marca cuál se usará con el próximo color.
    const pintarEstilo = () =>
      this.pintarEstilos($("estilos-seleccion"), this.estilo, (estilo) => {
        this.estilo = estilo;
        pintarEstilo();
      });
    pintarEstilo();
    this.barra.hidden = false;
  }

  private elegirColor(color: string) {
    void this.enOrden(async () => { await this.subrayarCon(color); });
  }

  private async anotarMargen() {
    if (!this.seleccion || !this.libroId) return;
    const nota = await anotarMargen(this.libroId, this.seleccion, await this.dispositivo);
    await this.marcar(nota);
    this.mostrarGlobo(nota, { foco: true });
  }

  private async subrayarCon(color: string): Promise<Nota | undefined> {
    if (!this.seleccion || !this.libroId) return;
    const nota = await subrayar(this.libroId, this.seleccion, color, this.estilo, await this.dispositivo);
    await this.marcar(nota);
    return nota;
  }

  private async marcar(nota: Nota) {
    this.notas.set(nota.id, nota);
    await this.actualizarMarca(nota.ancla!.cfi);
    this.seleccion = null;
    this.lector.limpiarSeleccion();
    this.barra.hidden = true;
  }

  private enPasaje(cfi: string) {
    return Array.from(this.notas.values()).filter((n) => n.ancla?.cfi === cfi)
      .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id));
  }

  private async actualizarMarca(cfi: string) {
    const notas = this.enPasaje(cfi);
    const visible = notas.find((n) => n.color) ?? notas[0];
    if (visible) await this.lector.ponerMarca(marcaDe(visible));
    else await this.lector.quitarMarca(cfi);
  }

  // «Nota»: subraya con el primer color de la paleta y abre el editor directamente.
  private async subrayarConNota() {
    if (!this.libroId) return;
    const [color] = await paletaDe(this.libroId);
    const nota = await this.subrayarCon(color);
    if (nota) this.mostrarGlobo(nota, { foco: true }); // nota nueva: a escribir directamente
  }

  // ---------- Globo de una nota ----------

  /** La llama el lector al tocar un subrayado. */
  alTocarMarca(cfi: string) {
    return this.enOrden(async () => {
      if (!this.libroId) return;
      await this.cerrarEditores();
      $("panel-pagina").hidden = true;
      const [nota] = this.enPasaje(cfi);
      if (nota) this.mostrarGlobo(nota);
    });
  }

  private async siguienteNota() {
    if (!this.abierta) return;
    await this.guardarGlobo();
    const notas = this.enPasaje(this.abierta.ancla!.cfi);
    const indice = notas.findIndex((n) => n.id === this.abierta?.id);
    this.mostrarGlobo(notas[(indice + 1) % notas.length]);
  }

  // Sin texto, el globo abre directamente el editor; con texto, lo muestra con formato
  // y basta tocarlo para editarlo.
  private mostrarGlobo(nota: Nota, opciones: { editar?: boolean; foco?: boolean } = {}) {
    this.limpiarAviso();
    this.abierta = nota;
    this.barra.hidden = true;
    $("globo-cita").textContent = nota.ancla?.cita ?? "";
    this.globo.style.setProperty("--color-nota", nota.color ?? "");
    this.globo.dataset.tipo = nota.tipo;
    this.globo.classList.toggle("de-claude", nota.autor === "claude");
    const grupo = this.enPasaje(nota.ancla!.cfi);
    this.globo.toggleAttribute("data-varias", grupo.length > 1);
    $("globo-navegacion").hidden = grupo.length < 2;
    $("globo-contador").textContent = `${grupo.findIndex((n) => n.id === nota.id) + 1} de ${grupo.length}`;
    if (nota.color) {
      void this.pintarColores($("colores-globo"), (color) => this.cambiarAbierta({ color }), nota.color);
      this.pintarEstilos($("estilos-globo"), nota.estilo ?? "fondo", (estilo) => this.cambiarAbierta({ estilo }));
    } else {
      $("estilos-globo").replaceChildren();
    }
    this.globo.toggleAttribute("data-sin-color", !nota.color);
    this.reiniciarBorrar();
    this.globo.hidden = false;
    if (opciones.editar || opciones.foco || !nota.contenido) this.abrirEditor(Boolean(opciones.foco));
    else this.mostrarTexto(nota.contenido);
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
    this.notas.set(editada.id, editada);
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

  private async cerrarEditores() {
    await this.guardarGlobo();
    await this.hojas.cerrar();
    this.seleccion = null;
    this.barra.hidden = true;
    this.abierta = null;
    this.globo.hidden = true;
    $("edicion-nota").hidden = true;
    this.reiniciarBorrar();
  }

  private cambiarAbierta(cambios: { color?: string; estilo?: EstiloMarca }) {
    void this.enOrden(async () => {
      if (!this.abierta?.color) return;
      const seguirEditando = this.editando;
      await this.guardarGlobo();
      const editada = await cambiarNota(this.abierta.id, cambios);
      this.notas.set(editada.id, editada);
      await this.actualizarMarca(editada.ancla!.cfi);
      this.mostrarGlobo(editada, { editar: seguirEditando });
    });
  }

  private async borrarAbierta() {
    const nota = this.abierta;
    if (!nota) return;
    await quitarNota(nota.id);
    this.notas.delete(nota.id);
    this.abierta = null;
    await this.actualizarMarca(nota.ancla!.cfi);
    await this.cerrarEditores();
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

function marcaDe(nota: Nota): Marca {
  const cfi = nota.ancla!.cfi;
  return nota.color ? { cfi, color: nota.color, estilo: nota.estilo ?? "fondo" } : { cfi, estilo: "margen" };
}

// Solo elegimos la hoja al pulsar una opción. Desplegar y cerrar el menú
// no interrumpe la edición de una nota ni borra una entrada vacía.
function montarMenuNotas() {
  const grupo = $("acciones-notas");
  const boton = $("btn-notas");
  const menu = $("menu-notas");

  function mostrar(abierto: boolean) {
    menu.hidden = !abierto;
    boton.setAttribute("aria-expanded", String(abierto));
  }
  function cerrar() {
    if (!menu.hidden) mostrar(false);
  }
  function cerrarFuera(ev: Event) {
    if (!menu.hidden && !grupo.contains(ev.target as Node)) cerrar();
  }

  boton.addEventListener("click", () => {
    mostrar(menu.hasAttribute("hidden"));
    boton.focus({ preventScroll: true });
  });
  menu.addEventListener("click", (ev) => {
    if ((ev.target as Element).closest("button")) cerrar();
  });
  grupo.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !menu.hidden) {
      cerrar();
      boton.focus();
    }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      mostrar(true);
      const opciones = Array.from(menu.querySelectorAll<HTMLButtonElement>("button:enabled"));
      const actual = opciones.findIndex((opcion) => opcion === document.activeElement);
      const siguiente = ev.key === "ArrowDown" ? actual + 1 : actual - 1;
      if (siguiente < 0) opciones[opciones.length - 1]?.focus();
      else (opciones[siguiente] ?? opciones[0])?.focus();
    }
  });
  document.addEventListener("pointerdown", cerrarFuera);
  document.addEventListener("focusin", cerrarFuera);
  // Los toques en el EPUB ocurren en otro documento y no llegan al de la barra.
  window.addEventListener("blur", cerrar);
  return cerrar;
}

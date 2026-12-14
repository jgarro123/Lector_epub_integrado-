// Pantalla de notas de la entrega 2.1: la barra de selección (para subrayar) y el globo
// de cada subrayado (para ver, escribir, cambiar o borrar su nota).
//
// Flujo:
//   seleccionar texto → aparece la barra → tocar un color: queda subrayado
//                                        → tocar «Nota»: subrayado + editor abierto
//   tocar un subrayado → globo con la cita y la nota → escribir, color, estilo, borrar
//
// La nota se guarda SOLA, sin botón (§8.3): poco después de dejar de escribir, y también al
// cerrar el globo, al cambiar color o estilo, al pasar de página o al volver a la biblioteca.
//
// El aspecto final lo define el diseño (docs/diseno.md); aquí el marcado es semántico.
import type { Lector, Seleccion } from "./lector";
import type { EstiloMarca, Nota } from "./core/notas";
import { esLarga } from "./core/notas";
import { markdownAHtml } from "./markdown";
import { cambiarNota, notasDe, paletaDe, quitarNota, subrayar } from "./notas";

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
  private notas = new Map<string, Nota>(); // por cfi del ancla
  private seleccion: Seleccion | null = null;
  private estilo: EstiloMarca = "fondo"; // el último estilo elegido se mantiene al seguir subrayando
  private abierta: Nota | null = null; // nota que muestra el globo
  private pendiente: ReturnType<typeof setTimeout> | undefined; // guardado programado
  private avisoGuardada: ReturnType<typeof setTimeout> | undefined;
  // Cierres en curso (cada uno guarda antes de esconder). Abrir otra nota espera a que terminen:
  // así nunca se ve un texto viejo ni un cierre atrasado esconde la nota recién abierta.
  private cerrando: Promise<void> = Promise.resolve();

  private barra = $("barra-seleccion");
  private globo = $("globo-nota");

  constructor(
    private lector: Lector,
    private dispositivo: Promise<string>,
  ) {
    $("btn-nota-seleccion").addEventListener("click", () => void this.subrayarConNota());
    $<HTMLInputElement>("color-amplio-seleccion").addEventListener("change", (e) =>
      void this.subrayarCon((e.target as HTMLInputElement).value),
    );
    $<HTMLInputElement>("color-amplio-globo").addEventListener("change", (e) =>
      void this.cambiarAbierta({ color: (e.target as HTMLInputElement).value }),
    );
    // Tocar el texto de una nota lo vuelve editable.
    $("globo-contenido").addEventListener("click", () => this.abrirEditor(true));
    // Mientras se escribe, se guarda poco después de la última tecla.
    $("editor-nota").addEventListener("input", () => {
      clearTimeout(this.pendiente);
      this.pendiente = setTimeout(() => void this.guardarPendiente(), ESPERA_GUARDADO_MS);
    });
    $("btn-cerrar-globo").addEventListener("click", () => void this.cerrarGlobo());
    this.prepararBorrar();
  }

  /** Carga las notas del libro que se va a abrir y devuelve sus marcas para dibujarlas. */
  async cargarLibro(libroId: string) {
    await this.cerrar();
    this.libroId = libroId;
    const notas = await notasDe(libroId);
    this.notas = new Map(notas.filter((n) => n.ancla).map((n) => [n.ancla!.cfi, n]));
    return notas
      .filter((n) => n.ancla && n.color)
      .map((n) => ({ cfi: n.ancla!.cfi, color: n.color!, estilo: n.estilo ?? "fondo" }));
  }

  /** Oculta barra y globo (al volver a la biblioteca), guardando antes lo que se estuviera escribiendo. */
  async cerrar() {
    this.seleccion = null;
    this.barra.hidden = true;
    await this.cerrarGlobo();
  }

  // ---------- Selección y barra ----------

  /** La llama el lector cada vez que cambia la selección de texto. */
  async alSeleccionar(seleccion: Seleccion | null) {
    this.seleccion = seleccion;
    if (!seleccion || !this.libroId) {
      this.barra.hidden = true;
      return;
    }
    await this.cerrarGlobo();
    await this.pintarColores($("colores-seleccion"), (color) => void this.subrayarCon(color));
    // Elegir un estilo no subraya todavía: marca cuál se usará con el próximo color.
    const pintarEstilo = () =>
      this.pintarEstilos($("estilos-seleccion"), this.estilo, (estilo) => {
        this.estilo = estilo;
        pintarEstilo();
      });
    pintarEstilo();
    this.barra.hidden = false;
  }

  private async subrayarCon(color: string): Promise<Nota | undefined> {
    if (!this.seleccion || !this.libroId) return;
    const nota = await subrayar(this.libroId, this.seleccion, color, this.estilo, await this.dispositivo);
    this.notas.set(nota.ancla!.cfi, nota);
    await this.lector.ponerMarca({ cfi: nota.ancla!.cfi, color, estilo: this.estilo });
    this.lector.limpiarSeleccion();
    this.barra.hidden = true;
    return nota;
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
  async alTocarMarca(cfi: string) {
    await this.cerrando;
    const nota = this.notas.get(cfi);
    if (nota) this.mostrarGlobo(nota);
  }

  // Sin texto, el globo abre directamente el editor; con texto, lo muestra con formato
  // y basta tocarlo para editarlo.
  private mostrarGlobo(nota: Nota, opciones: { editar?: boolean; foco?: boolean } = {}) {
    this.abierta = nota;
    this.barra.hidden = true;
    $("globo-cita").textContent = nota.ancla?.cita ?? "";
    this.globo.style.setProperty("--color-nota", nota.color ?? "");
    void this.pintarColores($("colores-globo"), (color) => void this.cambiarAbierta({ color }), nota.color);
    this.pintarEstilos($("estilos-globo"), nota.estilo ?? "fondo", (estilo) => void this.cambiarAbierta({ estilo }));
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
    clearTimeout(this.pendiente);
    this.pendiente = undefined;
    if (!this.abierta || !this.editando) return;
    const contenido = $<HTMLTextAreaElement>("editor-nota").value.trim();
    if (contenido === this.abierta.contenido) return;
    // Si queda vacía, se guarda vacía: el subrayado sigue, solo que sin nota.
    const editada = await cambiarNota(this.abierta.id, { contenido });
    this.notas.set(editada.ancla!.cfi, editada);
    if (this.abierta?.id === editada.id) this.abierta = editada;
    this.globo.classList.toggle("larga", esLarga(contenido));
    this.avisarGuardada();
  }

  // Señal discreta de que se guardó: el diseño la muestra con #globo-nota[data-estado="guardada"].
  private avisarGuardada() {
    clearTimeout(this.avisoGuardada);
    this.globo.dataset.estado = "guardada";
    this.avisoGuardada = setTimeout(() => delete this.globo.dataset.estado, 1500);
  }

  private cerrarGlobo(): Promise<void> {
    this.cerrando = this.cerrando.then(async () => {
      await this.guardarPendiente();
      this.abierta = null;
      this.globo.hidden = true;
      $("edicion-nota").hidden = true;
    });
    return this.cerrando;
  }

  private async cambiarAbierta(cambios: { color?: string; estilo?: EstiloMarca }) {
    if (!this.abierta) return;
    const seguirEditando = this.editando;
    await this.guardarPendiente(); // primero el texto, para no perderlo
    const editada = await cambiarNota(this.abierta.id, cambios);
    this.notas.set(editada.ancla!.cfi, editada);
    await this.lector.ponerMarca({ cfi: editada.ancla!.cfi, color: editada.color!, estilo: editada.estilo ?? "fondo" });
    this.mostrarGlobo(editada, { editar: seguirEditando });
  }

  // Borrar pide un segundo toque, igual que quitar un libro.
  private armado: ReturnType<typeof setTimeout> | undefined;
  private prepararBorrar() {
    const boton = $("btn-borrar-nota");
    boton.addEventListener("click", async () => {
      if (!this.armado) {
        boton.textContent = "¿Borrar? Toca otra vez";
        boton.classList.add("armado");
        this.armado = setTimeout(() => this.reiniciarBorrar(), 4000);
        return;
      }
      this.reiniciarBorrar();
      const nota = this.abierta;
      if (!nota) return;
      await quitarNota(nota.id);
      this.notas.delete(nota.ancla!.cfi);
      await this.lector.quitarMarca(nota.ancla!.cfi);
      clearTimeout(this.pendiente); // lo que se estuviera escribiendo ya no importa: la nota se borró
      this.pendiente = undefined;
      this.abierta = null;
      await this.cerrarGlobo();
    });
  }
  private reiniciarBorrar() {
    clearTimeout(this.armado);
    this.armado = undefined;
    const boton = $("btn-borrar-nota");
    boton.textContent = "Borrar";
    boton.classList.remove("armado");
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

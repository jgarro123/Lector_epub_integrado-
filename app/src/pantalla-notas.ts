// Pantalla de notas de la entrega 2.1: la barra de selección (para subrayar) y el globo
// de cada subrayado (para ver, escribir, cambiar o borrar su nota).
//
// Flujo:
//   seleccionar texto → aparece la barra → tocar un color: queda subrayado
//                                        → tocar «Nota»: subrayado + editor abierto
//   tocar un subrayado → globo con la cita y la nota → editar, color, estilo, borrar
//
// El aspecto final lo define el diseño (docs/diseno.md); aquí el marcado es semántico.
import type { Lector, Seleccion } from "./lector";
import type { EstiloMarca, Nota } from "./core/notas";
import { esLarga } from "./core/notas";
import { markdownAHtml } from "./markdown";
import { cambiarNota, notasDe, paletaDe, quitarNota, subrayar } from "./notas";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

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
    $("btn-editar-nota").addEventListener("click", () => this.abrirEditor());
    $("btn-guardar-nota").addEventListener("click", () => void this.guardarEditor());
    $("btn-cancelar-nota").addEventListener("click", () => this.cerrarEditor());
    $("btn-cerrar-globo").addEventListener("click", () => this.cerrarGlobo());
    this.prepararBorrar();
  }

  /** Carga las notas del libro que se va a abrir y devuelve sus marcas para dibujarlas. */
  async cargarLibro(libroId: string) {
    this.cerrar();
    this.libroId = libroId;
    const notas = await notasDe(libroId);
    this.notas = new Map(notas.filter((n) => n.ancla).map((n) => [n.ancla!.cfi, n]));
    return notas
      .filter((n) => n.ancla && n.color)
      .map((n) => ({ cfi: n.ancla!.cfi, color: n.color!, estilo: n.estilo ?? "fondo" }));
  }

  /** Oculta barra y globo (al volver a la biblioteca). */
  cerrar() {
    this.seleccion = null;
    this.barra.hidden = true;
    this.cerrarGlobo();
  }

  // ---------- Selección y barra ----------

  /** La llama el lector cada vez que cambia la selección de texto. */
  async alSeleccionar(seleccion: Seleccion | null) {
    this.seleccion = seleccion;
    if (!seleccion || !this.libroId) {
      this.barra.hidden = true;
      return;
    }
    this.cerrarGlobo();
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
    if (nota) {
      this.mostrarGlobo(nota);
      this.abrirEditor();
    }
  }

  // ---------- Globo de una nota ----------

  /** La llama el lector al tocar un subrayado. */
  alTocarMarca(cfi: string) {
    const nota = this.notas.get(cfi);
    if (nota) this.mostrarGlobo(nota);
  }

  private mostrarGlobo(nota: Nota) {
    this.abierta = nota;
    this.barra.hidden = true;
    $("globo-cita").textContent = nota.ancla?.cita ?? "";
    const contenido = $("globo-contenido");
    contenido.innerHTML = nota.contenido ? markdownAHtml(nota.contenido) : "";
    contenido.hidden = !nota.contenido;
    // Breve: se ve como globo. Larga (más de ~280 caracteres o varios párrafos): como ficha.
    this.globo.classList.toggle("larga", esLarga(nota.contenido));
    $("btn-editar-nota").textContent = nota.contenido ? "Editar nota" : "Escribir nota";
    this.globo.style.setProperty("--color-nota", nota.color ?? "");
    void this.pintarColores($("colores-globo"), (color) => void this.cambiarAbierta({ color }), nota.color);
    this.pintarEstilos($("estilos-globo"), nota.estilo ?? "fondo", (estilo) => void this.cambiarAbierta({ estilo }));
    this.cerrarEditor();
    this.reiniciarBorrar();
    this.globo.hidden = false;
  }

  private cerrarGlobo() {
    this.abierta = null;
    this.globo.hidden = true;
    this.cerrarEditor();
  }

  private async cambiarAbierta(cambios: { color?: string; estilo?: EstiloMarca; contenido?: string }) {
    if (!this.abierta) return;
    const editada = await cambiarNota(this.abierta.id, cambios);
    this.notas.set(editada.ancla!.cfi, editada);
    if (cambios.color || cambios.estilo) {
      await this.lector.ponerMarca({ cfi: editada.ancla!.cfi, color: editada.color!, estilo: editada.estilo ?? "fondo" });
    }
    this.mostrarGlobo(editada);
  }

  private abrirEditor() {
    const editor = $<HTMLTextAreaElement>("editor-nota");
    editor.value = this.abierta?.contenido ?? "";
    $("edicion-nota").hidden = false;
    $("btn-editar-nota").hidden = true;
    editor.focus();
  }

  private cerrarEditor() {
    $("edicion-nota").hidden = true;
    $("btn-editar-nota").hidden = false;
  }

  private async guardarEditor() {
    await this.cambiarAbierta({ contenido: $<HTMLTextAreaElement>("editor-nota").value.trim() });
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
      this.cerrarGlobo();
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

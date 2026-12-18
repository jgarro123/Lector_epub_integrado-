import { TurnoBusqueda, type GrupoBusqueda } from "./core/busqueda";
import { abrirHoja, cerrarHoja } from "./hojas";
import type { Lector } from "./lector";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Resultado = GrupoBusqueda["resultados"][number];

export class PantallaBusqueda {
  private boton = $<HTMLButtonElement>("btn-buscar");
  private hoja = $("hoja-busqueda");
  private texto = $<HTMLInputElement>("texto-busqueda");
  private resumen = $("resumen-busqueda");
  private lista = $("resultados-busqueda");
  private navegacion = $("navegar-busqueda");
  private anterior = $<HTMLButtonElement>("btn-resultado-anterior");
  private siguiente = $<HTMLButtonElement>("btn-resultado-siguiente");
  private resultados: Resultado[] = [];
  private grupos = new Map<number, HTMLOListElement>();
  private turno = new TurnoBusqueda();
  private espera?: ReturnType<typeof setTimeout>;
  private indice = -1;
  private buscando = false;
  private saltando = false;

  constructor(private lector: Lector, private guardar: () => Promise<void>,
    private barras: { mostrar(): void; ocultar(): void }) {
    this.boton.onclick = () => this.listaVisible ? this.cerrar() : void this.abrir();
    $("btn-cerrar-busqueda").onclick = $("btn-salir-busqueda").onclick = () => this.cerrar();
    this.texto.oninput = () => this.consultar(false);
    this.texto.onkeydown = ev => {
      if (ev.key === "Enter" && !ev.isComposing) {
        ev.preventDefault();
        this.consultar(true);
      }
    };
    this.lista.onclick = ev => {
      const fila = (ev.target as Element).closest<HTMLElement>(".resultado-busqueda");
      if (!fila || this.saltando) return;
      const indice = Number(fila.dataset.indice);
      if (fila.hasAttribute("data-adelante")) {
        this.revelar(fila, this.resultados[indice]);
        return;
      }
      void this.ir(indice);
    };
    this.anterior.onclick = () => void this.ir(this.indice - 1);
    this.siguiente.onclick = () => void this.ir(this.indice + 1);
    $("btn-lista-busqueda").onclick = () => void this.abrir();
  }

  get listaVisible() { return !this.hoja.hidden; }
  get navegando() { return !this.navegacion.hidden; }

  habilitar() { this.boton.disabled = false; }

  async abrir() {
    if (this.boton.disabled || this.saltando) return;
    if (!this.listaVisible) {
      await this.guardar();
      if (this.boton.disabled) return;
      this.lector.limpiarSeleccion();
      const volverALista = this.navegando;
      this.navegacion.hidden = true;
      this.barras.mostrar();
      abrirHoja(this.hoja, () => {
        this.boton.setAttribute("aria-expanded", "false");
        // Otra hoja puede cerrar la lupa. Al saltar conservamos los resultados
        // y el resaltado para recorrer las coincidencias sin repetir la consulta.
        if (!this.navegando) this.limpiar();
      });
      this.boton.setAttribute("aria-expanded", "true");
      if (volverALista) {
        const fila = this.filaActual();
        fila?.scrollIntoView({ block: "nearest" });
        fila?.querySelector("button")?.focus({ preventScroll: true });
        return;
      }
      this.consultar(true);
    }
    this.texto.focus({ preventScroll: true });
    this.texto.select();
  }

  cerrar() {
    this.navegacion.hidden = true;
    if (this.listaVisible) {
      cerrarHoja();
      this.boton.focus({ preventScroll: true });
    } else this.limpiar();
  }

  olvidarLibro() {
    this.cerrar();
    this.texto.value = "";
    this.boton.disabled = true;
  }

  private limpiar() {
    clearTimeout(this.espera);
    this.turno.cancelar();
    this.lector.limpiarBusqueda();
    this.resultados = [];
    this.grupos.clear();
    this.lista.replaceChildren();
    this.lista.scrollTop = 0;
    this.indice = -1;
    this.buscando = false;
  }

  private consultar(inmediata: boolean) {
    this.limpiar();
    const consulta = this.texto.value.trim().replace(/\s+/g, " ");
    if (Array.from(consulta).length < 2) {
      this.resumen.textContent = "Escribí al menos dos letras.";
      return;
    }
    this.buscando = true;
    this.actualizar();
    const iniciar = () => this.turno.ejecutar(
      () => this.lector.buscar(consulta),
      grupo => this.agregar(grupo),
      () => { this.buscando = false; this.actualizar(); },
      error => {
        console.error("No se pudo buscar en el libro", error);
        this.buscando = false;
        this.actualizar();
        this.resumen.textContent = "No se pudo completar la búsqueda. Volvé a intentarlo.";
      },
    );
    if (inmediata) void iniciar();
    else this.espera = setTimeout(iniciar, 300);
  }

  private agregar(grupo: GrupoBusqueda) {
    let lista = this.grupos.get(grupo.id);
    if (!lista) {
      const li = document.createElement("li");
      li.className = "grupo-busqueda";
      li.dataset.capitulo = String(grupo.id);
      const titulo = document.createElement("h3");
      titulo.textContent = grupo.titulo;
      lista = document.createElement("ol");
      li.append(titulo, lista);
      this.lista.append(li);
      this.grupos.set(grupo.id, lista);
    }
    const bloque = document.createDocumentFragment();
    for (const resultado of grupo.resultados) {
      const li = document.createElement("li");
      li.className = "resultado-busqueda";
      li.dataset.cfi = resultado.cfi;
      li.dataset.indice = String(this.resultados.length);
      this.resultados.push(resultado);
      const boton = document.createElement("button");
      li.append(boton);
      if (resultado.adelante) {
        // El extracto futuro ni siquiera se expone al lector de pantalla.
        li.dataset.adelante = "";
        boton.textContent = "Más adelante · Tocar para revelar";
      } else this.revelar(li, resultado);
      bloque.append(li);
    }
    lista.append(bloque);
    this.actualizar();
  }

  private revelar(fila: HTMLElement, resultado: Resultado) {
    fila.removeAttribute("data-adelante");
    const { pre, match, post } = resultado.excerpt;
    const marca = document.createElement("mark");
    marca.textContent = match;
    fila.querySelector("button")!.replaceChildren(pre, marca, post);
  }

  private actualizar() {
    const n = this.resultados.length, grupos = this.grupos.size;
    const total = n + (n === 1 ? " coincidencia" : " coincidencias") +
      " en " + grupos + (grupos === 1 ? " capítulo" : " capítulos");
    this.resumen.textContent = this.buscando
      ? (n ? total + " · Buscando…" : "Buscando…")
      : (n ? total : "Sin resultados");
    this.anterior.disabled = this.saltando || this.indice <= 0;
    this.siguiente.disabled = this.saltando || this.indice >= n - 1;
    $("posicion-busqueda").textContent = (this.indice + 1) + " de " + n + (this.buscando ? "…" : "");
  }

  private filaActual() {
    return this.lista.querySelector<HTMLElement>(`[data-indice="${this.indice}"]`);
  }

  private async ir(indice: number) {
    const resultado = this.resultados[indice];
    if (this.saltando || !resultado) return;
    this.saltando = true;
    this.actualizar();
    let fallo = false;
    try {
      await this.lector.irAResultado(resultado.cfi);
      if (resultado !== this.resultados[indice]) return;
      this.filaActual()?.removeAttribute("aria-current");
      this.indice = indice;
      const fila = this.filaActual()!;
      this.revelar(fila, resultado);
      fila.setAttribute("aria-current", "true");
      this.navegacion.hidden = false;
      if (this.listaVisible) cerrarHoja();
      this.barras.ocultar();
    } catch (error) {
      console.error("No se pudo abrir el resultado", error);
      fallo = resultado === this.resultados[indice];
    } finally {
      this.saltando = false;
      this.actualizar();
    }
    if (fallo) {
      if (this.navegando) await this.abrir();
      this.resumen.textContent = "No se pudo abrir ese pasaje.";
    }
  }
}

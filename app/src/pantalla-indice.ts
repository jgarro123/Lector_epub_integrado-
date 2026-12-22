// El índice del libro y la regla del pie. Tocar la regla abre la lista de capítulos;
// arrastrarla recorre el libro mostrando el nombre del capítulo, y al soltar se salta allí.
// Las dos cosas son consultas: no cambian el avance y dejan «Volver a donde ibas».
import { capituloEn, fraccionDeRegla } from "./core/navegacion";
import { abrirHoja, cerrarHoja } from "./hojas";
import type { Lector, LineaIndice } from "./lector";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// Por debajo de esto es un toque con el dedo algo inquieto, no un arrastre.
const UMBRAL = 8;
// Alejar el dedo de la regla antes de soltar es la forma de arrepentirse.
const LEJOS = 90;

export class PantallaIndice {
  private hoja = $("hoja-indice");
  private lista = $("lista-indice");
  private regla = $("regla-lectura");
  private aviso = $("aviso-regla");
  private lineas: LineaIndice[] = [];
  private arrastre?: { x: number; y: number; id: number; movida: boolean; fraccion: number; cancelada: boolean };
  private ignorarClic = false;

  constructor(private lector: Lector, private cerrarOtras: () => Promise<void>) {
    this.regla.onclick = () => {
      if (this.ignorarClic) this.ignorarClic = false;
      else void this.alternar();
    };
    this.regla.onkeydown = ev => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();
      void this.alternar();
    };
    this.regla.onpointerdown = ev => this.empezar(ev);
    this.regla.onpointermove = ev => this.mover(ev);
    this.regla.onpointerup = ev => this.soltar(ev);
    this.regla.onpointercancel = () => this.terminar();
    $("btn-cerrar-indice").onclick = () => cerrarHoja();
    this.lista.onclick = ev => {
      const boton = (ev.target as Element).closest<HTMLElement>("[data-linea]");
      const href = boton && this.lineas[Number(boton.dataset.linea)].href;
      if (href) void this.ir(() => this.lector.saltarAUbicacion(href));
    };
  }

  private async alternar() {
    const abierta = !this.hoja.hidden;
    await this.cerrarOtras();
    if (abierta) return;
    this.pintar();
    abrirHoja(this.hoja, () => this.regla.setAttribute("aria-expanded", "false"));
    this.regla.setAttribute("aria-expanded", "true");
    const actual = this.lista.querySelector<HTMLElement>("[aria-current]");
    actual?.scrollIntoView({ block: "center" });
    (actual ?? $("btn-cerrar-indice")).focus({ preventScroll: true });
  }

  private pintar() {
    this.lineas = this.lector.indice();
    $("indice-vacio").hidden = this.lineas.length > 0;
    this.lista.replaceChildren(...this.lineas.map((linea, i) => {
      const li = document.createElement("li");
      li.style.setProperty("--nivel", String(Math.min(linea.nivel, 3)));
      // Algunas entradas («Primera parte») no llevan a ninguna página.
      const el = document.createElement(linea.href ? "button" : "span");
      el.className = "linea-indice";
      el.textContent = linea.etiqueta;
      if (linea.href) el.dataset.linea = String(i);
      if (linea.actual) el.setAttribute("aria-current", "true");
      li.append(el);
      return li;
    }));
  }

  private async ir(saltar: () => Promise<void>) {
    try {
      await this.cerrarOtras();
      await saltar();
    } catch (error) {
      console.error("No se pudo ir a ese lugar del libro", error);
    }
  }

  // ---------- Arrastrar la regla ----------

  private empezar(ev: PointerEvent) {
    this.ignorarClic = false;
    if (!ev.isPrimary || ev.button !== 0 || !this.lector.ubicacionActual()) return;
    this.arrastre = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, movida: false, fraccion: 0, cancelada: false };
  }

  private mover(ev: PointerEvent) {
    const a = this.arrastre;
    if (!a || ev.pointerId !== a.id) return;
    if (!a.movida) {
      if (Math.abs(ev.clientX - a.x) < UMBRAL) return;
      a.movida = true;
      this.regla.setPointerCapture(ev.pointerId);
      this.regla.classList.add("arrastrando");
    }
    const { left, width } = this.regla.getBoundingClientRect();
    a.fraccion = fraccionDeRegla(ev.clientX, left, width);
    a.cancelada = Math.abs(ev.clientY - a.y) > LEJOS;
    this.regla.style.setProperty("--arrastre", String(a.fraccion));
    this.aviso.hidden = false;
    this.aviso.textContent = a.cancelada ? "Suelta para quedarte donde estás" :
      capituloEn(this.lector.capitulos(), a.fraccion) ?? `${Math.round(a.fraccion * 100)} %`;
  }

  private soltar(ev: PointerEvent) {
    const a = this.arrastre;
    if (!a || ev.pointerId !== a.id) return;
    this.terminar();
    if (!a.movida) return;
    // El navegador envía todavía un clic al soltar: no debe abrir el índice.
    this.ignorarClic = true;
    setTimeout(() => { this.ignorarClic = false; });
    if (!a.cancelada) void this.ir(() => this.lector.saltarAFraccion(a.fraccion));
  }

  private terminar() {
    this.arrastre = undefined;
    this.regla.classList.remove("arrastrando");
    this.aviso.hidden = true;
  }
}

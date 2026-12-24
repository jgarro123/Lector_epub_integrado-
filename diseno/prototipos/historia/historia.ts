// La historia lectora en pantalla: los mismos gestos, teclas, giro del teléfono y botones que la espina
// de un libro. Tres profundidades en un solo lienzo que se acerca: toda la historia, un periodo y sus días.
// La cuarta es la espina de siempre de cada libro, que se abre al tocar su portada.
import type { FuenteEscrita } from "../../../app/src/letra-a-mano";
import { LetraAMano } from "../../../app/src/letra-a-mano";
import { lienzoLibre } from "../../../app/src/lienzo-libre";
import { esc } from "../../../app/src/pez";
import {
  acomodar, diaCorto, diaEntero, hiloDeCubierta, marcoDeMiniatura, medidas, miniaturaHistoria, nivelDe, notaEntera, pieDeCubierta, pintarVentana,
  relatoDeTramo, situarCubiertas, tinte, type Cubierta, type Plano,
} from "./dibujo";
import { nombrar, periodoDe, vecino, type Historia, type Momento, type Nivel, type Periodo, type Punto, type Tramo } from "./tiempo";

/** Dónde se está mirando, sin píxeles: vale aunque gire la pantalla o llegue una nota. */
interface Sitio { centro: Momento; dias: number } // cuántos «días con historia» caben a lo ancho. 0: todos
const DESLIZ_MS = 260;
const SOSTENER_MS = 420;
const TODO: Sitio = { centro: 0, dias: 0 };

export interface Acciones {
  abrirLibro(libroId: string, notaId?: string): void; // su espina
  salir(): void;
}

export class HistoriaLectora {
  private dialogo = document.querySelector<HTMLDialogElement>("#historia")!;
  private pantalla = this.dialogo.querySelector<HTMLElement>(".pantalla")!;
  private lienzo = this.dialogo.querySelector<HTMLElement>(".lienzo")!;
  private letra: LetraAMano;
  private h?: Historia;
  private tel = false;
  private W = 0; private H = 0;
  private px = 0;
  private izq = 0; // el desplazamiento, con decimales
  private plano?: Plano;
  private el?: HTMLElement; private mundo?: HTMLElement; private ventana?: HTMLElement; private capaNotas?: HTMLElement;
  private capaLibros?: HTMLElement; private capaNombre?: HTMLElement; private hilos?: SVGElement;
  private pintada: [number, number] = [0, 0];
  private cubiertas = new Map<string, HTMLElement>();
  private ultimaIzq = 0;
  private deslices = new Map<string, { x: number; px: number; falta: number; desde: number }>();
  private pila: Sitio[] = [];
  private relato = false;
  private foco?: string; // el libro destacado: el de la espina desde la que se entró
  private desplegada?: { cerrar(): void };
  private animacion = 0; private pendiente = 0;
  private sitio: Sitio = TODO;
  private quieto = matchMedia("(prefers-reduced-motion: reduce)");
  medicion = { acomodar: 0, pintar: 0 };

  constructor(private acciones: Acciones, escritas: FuenteEscrita) {
    this.letra = new LetraAMano(escritas);
    this.dialogo.onkeydown = ev => this.tecla(ev);
    this.dialogo.oncancel = ev => { ev.preventDefault(); this.retroceder(); };
    this.dialogo.onclick = ev => this.tocar(ev.target as Element);
    // Se sigue al puntero también con la historia cerrada: al volver de un libro puede estar quieto sobre otra portada.
    let puntero = "";
    for (const tipo of ["pointerdown", "pointermove"] as const) window.addEventListener(tipo, ev => {
      const donde = ev.clientX + "," + ev.clientY;
      this.punteroSeMovio = donde !== puntero;
      puntero = donde;
    }, { capture: true, passive: true });
    let espera = 0;
    window.addEventListener("resize", () => {
      clearTimeout(espera);
      if (this.dialogo.open) espera = window.setTimeout(() => { if (!this.relato) this.recordar(); this.dibujar(); }, 80);
    });
  }

  /** `libroId`: se entra desde su espina y la historia se abre en él, con los demás libros suaves. */
  abrir(h: Historia, desde: { nombre: string; libroId?: string }) {
    this.h = h;
    this.pila = [];
    this.relato = false;
    this.foco = desde.libroId;
    this.sitio = TODO;
    this.dialogo.querySelector(".volver-cajon")!.textContent = desde.nombre;
    if (!this.dialogo.open) this.dialogo.showModal();
    this.tomarMedidas();
    const suyos = h.tramos.filter(t => t.libro.id === desde.libroId);
    if (suyos.length) this.sitio = this.sitioDe(suyos[0].desde, suyos.at(-1)!.hasta, 0.62);
    this.dibujar();
  }

  /** Volver desde la espina de un libro: todo está como quedó. */
  reabrir(libroId?: string) {
    this.dialogo.showModal();
    this.dibujar();
    if (libroId) [...this.cubiertas.values()].find(c => c.dataset.libro === libroId)?.focus({ preventScroll: true });
  }

  cerrar() {
    this.recordar();
    this.soltar();
    cancelAnimationFrame(this.animacion);
    this.dialogo.close();
  }

  // ——— Medidas y sitio ———

  private tomarMedidas() {
    const { clientWidth: w, clientHeight: alto } = this.dialogo;
    this.W = Math.max(w, alto);
    this.tel = this.W < 900;
    this.dialogo.classList.toggle("vertical", alto > w);
    this.dialogo.style.setProperty("--ancho", w + "px");
    this.pantalla.classList.toggle("tel", this.tel);
    this.pantalla.style.width = this.W + "px";
    this.pantalla.style.height = Math.min(w, alto) + "px";
    this.dialogo.scrollTo(0, 0);
    this.H = this.lienzo.clientHeight;
  }

  /** El sitio en el que un rato de la historia ocupa casi toda la pantalla. */
  private sitioDe(a: Momento, b: Momento, cuanto = 0.88): Sitio {
    const { escala, desde, hoy } = this.h!;
    const u1 = escala.u(Math.max(a, desde)), u2 = Math.max(u1 + 0.1, escala.u(Math.min(b, hoy)));
    return { centro: escala.t((u1 + u2) / 2), dias: (u2 - u1) / cuanto };
  }

  private pxDe({ dias }: Sitio) {
    const { lejos, cerca } = medidas(this.h!, this.W, this.tel);
    return dias ? Math.max(lejos, Math.min(cerca, this.W / dias)) : lejos;
  }

  private recordar() {
    if (!this.h || !this.plano || !this.el?.isConnected) return;
    const { lejos } = medidas(this.h, this.W, this.tel);
    this.sitio = this.px <= lejos * 1.01 ? TODO : { centro: this.tiempoEn(this.W / 2), dias: this.W / this.px };
  }

  private tiempoEn(x: number): Momento {
    const u = (this.izq + x - this.plano!.x0) / this.px;
    return this.h!.escala.t(Math.max(0, Math.min(this.h!.escala.total, u)));
  }

  /** Lo que se está viendo, de una punta a la otra. */
  private aLaVista(): [Momento, Momento] {
    const orilla = this.W * 0.07;
    return [this.tiempoEn(orilla), Math.max(this.tiempoEn(orilla), this.tiempoEn(this.W - orilla) - 0.01)];
  }

  // ——— Dibujar ———

  private dibujar() {
    if (!this.h) return;
    this.desplegada = undefined;
    this.tomarMedidas();
    if (!this.h.tramos.length) {
      this.lienzo.innerHTML = `<div class="vacio-msg" style="left:50%;width:min(520px,80%);top:36%">Tu historia crece con lo que leas.<br>Cada libro dejará aquí su portada, y cada nota, una barra.</div>`;
      return;
    }
    if (this.relato) return this.leer();
    this.px = this.pxDe(this.sitio);
    const el = this.el = document.createElement("div");
    el.className = "abierto todo";
    el.tabIndex = 0;
    el.setAttribute("aria-label", "Tu historia lectora. Con las flechas la recorres; con más y menos, la acercas y la alejas.");
    el.innerHTML = `<div class="mundo"><div class="ventana"><div class="capa-notas"></div><svg class="hilos" aria-hidden="true"></svg><div class="capa-libros"></div><div class="capa-nombre" aria-hidden="true"></div></div></div>`;
    this.mundo = el.querySelector<HTMLElement>(".mundo")!;
    this.ventana = el.querySelector<HTMLElement>(".ventana")!;
    this.capaNotas = el.querySelector<HTMLElement>(".capa-notas")!;
    this.capaLibros = el.querySelector<HTMLElement>(".capa-libros")!;
    this.capaNombre = el.querySelector<HTMLElement>(".capa-nombre")!;
    this.hilos = el.querySelector<SVGElement>(".hilos")!;
    this.cubiertas.clear();
    this.deslices.clear();
    this.lienzo.replaceChildren(el);
    this.lienzo.insertAdjacentHTML("beforeend", `<div class="mandos"></div>`);
    this.reacomodar();
    this.mover(this.sitio.dias ? this.plano!.X(this.sitio.centro) - this.W / 2 : 0);
    el.addEventListener("scroll", () => {
      // El navegador redondea: si el movimiento es nuestro, vale lo que ya teníamos.
      if (Math.abs(el.scrollLeft - this.izq) > 1) { this.izq = el.scrollLeft; this.soltar(); }
      this.pendiente ||= requestAnimationFrame(() => { this.pendiente = 0; if (el.isConnected) this.refrescar(); });
    }, { passive: true });
    lienzoLibre(el, () => this.dialogo.classList.contains("vertical"), (factor, en) => {
      cancelAnimationFrame(this.animacion);
      this.acercar(this.px * factor, en.x);
    });
    el.ondblclick = ev => {
      if ((ev.target as Element).closest("button:not(.vertebra-zona)")) return;
      this.ir(TODO);
    };
    // Pasar el ratón por una portada, o mantenerla tocada, dice qué libro es y destaca sus tramos y sus notas.
    // Solo cuenta si el puntero se mueve: al acercar, el navegador avisa de lo que queda debajo aunque esté quieto.
    const portadaDe = (ev: Event) => (ev.target as Element).closest<HTMLElement>(".cubierta") ?? undefined;
    el.addEventListener("pointermove", ev => {
      if (ev.pointerType !== "mouse" || ev.buttons || !this.punteroSeMovio) return;
      this.destacar(portadaDe(ev));
    });
    el.addEventListener("pointerleave", ev => { if (ev.pointerType === "mouse") this.destacar(); });
    let espera = 0, sostenida = false;
    el.addEventListener("pointerdown", ev => {
      clearTimeout(espera);
      sostenida = false;
      if (ev.pointerType === "mouse") return;
      this.destacar();
      const portada = portadaDe(ev);
      if (portada && ev.isPrimary) espera = window.setTimeout(() => { sostenida = true; this.destacar(portada); }, SOSTENER_MS);
    });
    for (const fin of ["pointerup", "pointercancel"]) el.addEventListener(fin, () => clearTimeout(espera));
    this.soltarEspera = () => clearTimeout(espera);
    // Mantenerla tocada es preguntar, no abrir.
    el.addEventListener("click", ev => { if (sostenida && ev.detail) { sostenida = false; ev.stopPropagation(); } }, true);
    el.addEventListener("contextmenu", ev => { if (portadaDe(ev)) ev.preventDefault(); });
    el.addEventListener("focusin", ev => { const p = portadaDe(ev); if (p?.matches(":focus-visible")) this.nombrar(p); });
    el.addEventListener("focusout", () => this.nombrar());
    el.focus({ preventScroll: true });
  }

  private sobre?: string; // el libro que se señala ahora mismo
  private nombrada?: string; // la portada que enseña su título
  private punteroSeMovio = false;
  private soltarEspera = () => {};

  private destacar(portada?: HTMLElement) {
    this.nombrar(portada);
    const libro = portada?.dataset.libro;
    if (libro === this.sobre) return;
    this.sobre = libro;
    this.pintada = [0, 0];
    this.refrescar();
  }

  private nombrar(portada?: HTMLElement) {
    const clave = portada?.dataset.clave;
    if (clave === this.nombrada) return;
    this.nombrada = clave;
    this.ponerCubiertas();
  }

  /** Al mover o acercar se deja de señalar: el libro señalado puede quedar fuera y lo demás se vería desvaído. */
  private soltar() {
    this.soltarEspera();
    this.nombrada = undefined;
    if (!this.sobre) return;
    this.sobre = undefined;
    this.pintada = [0, 0];
  }

  /** El libro por el que se entró sigue destacado solo mientras alguna de sus temporadas esté a la vista. */
  private mirarFoco() {
    if (!this.foco) return;
    const { X } = this.plano!, a = this.izq + 24, b = this.izq + this.W - 24;
    if (this.h!.tramos.some(t => t.libro.id === this.foco && X(t.hasta) > a && X(t.desde) < b)) return;
    this.foco = undefined;
    this.pintada = [0, 0];
  }

  /** Las cuentas de toda la historia. Solo cuando cambia el acercamiento o la pantalla. */
  private reacomodar() {
    const t0 = performance.now();
    this.plano = acomodar(this.h!, this.px, this.W, this.H, this.tel);
    this.medicion.acomodar = performance.now() - t0;
    this.mundo!.style.width = this.plano.ancho + "px";
    this.mundo!.style.height = this.H + "px";
    this.pintada = [0, 0];
  }

  private mover(x: number) {
    this.soltar();
    this.izq = Math.max(0, Math.min(this.plano!.ancho - this.W, x));
    this.el!.scrollLeft = this.izq;
    this.refrescar();
  }

  private acercar(px: number, x: number) {
    const { lejos, cerca } = medidas(this.h!, this.W, this.tel);
    px = Math.max(lejos, Math.min(cerca, px));
    if (Math.abs(px - this.px) < 1e-6) return;
    const u = (this.izq + x - this.plano!.x0) / this.px;
    this.px = px;
    this.enGesto = true;
    this.reacomodar();
    this.mover(this.plano!.x0 + u * px - x);
  }

  /** Tras cada movimiento. Las notas se rehacen solo si la vista se sale de lo ya pintado. */
  private refrescar() {
    const pl = this.plano!, h = this.h!, t0 = performance.now();
    this.mirarFoco();
    const a = this.izq, b = a + this.W;
    if (a < this.pintada[0] || b > this.pintada[1] || !this.pintada[1]) {
      // En pleno gesto solo se pinta lo que se ve. Al soltar, también lo de los lados, para arrastrar sin huecos.
      const margen = this.W * (this.enGesto ? 0.03 : 0.6);
      this.pintada = [Math.max(0, a - margen), Math.min(pl.ancho, b + margen)];
      const conFoco = this.capaNotas!.contains(document.activeElement);
      this.capaNotas!.innerHTML = pintarVentana(h, pl, this.pintada[0], this.pintada[1], this.sobre ?? this.foco) + this.cabeza(pl);
      if (conFoco) this.el!.focus({ preventScroll: true });
      this.ventana!.style.left = this.pintada[0] + "px";
      this.ponerLetra();
    }
    this.ponerCubiertas();
    this.mandos();
    this.medicion.pintar = performance.now() - t0;
  }

  private enGesto = false;
  private esperaLetra?: ReturnType<typeof setTimeout>;
  /** La letra a mano entra cuando el dibujo se queda quieto: recortar hojas a mitad del gesto lo frenaría. */
  private ponerLetra() {
    clearTimeout(this.esperaLetra);
    this.esperaLetra = setTimeout(() => {
      if (!this.capaNotas?.isConnected) return;
      if (this.enGesto) { this.enGesto = false; this.pintada = [0, 0]; return this.refrescar(); }
      this.letra.olvidarPendientes();
      void this.letra.colocar(this.capaNotas, id => this.h!.puntos.find(p => p.nota.id === id)?.nota);
    }, 90);
  }

  // Las portadas no se rehacen: se mueven. Volver a crear una imagen la haría parpadear.
  private ponerCubiertas() {
    const pl = this.plano!, [a, b] = this.pintada, { w, h, celda, altoCelda, conTitulo } = pl.cubiertas;
    const foco = this.sobre ?? this.foco, vivas = new Set<string>(), ahora = performance.now();
    const arrastre = Math.abs(this.izq - this.ultimaIzq) < this.W * 0.15;
    this.ultimaIzq = this.izq;
    let hilos = "", deslizando = false, nombre = "";
    for (const p of situarCubiertas(pl, this.izq)) {
      if (p.x + celda < a || p.x > b) { this.deslices.delete(p.c.tramos[0].id); continue; }
      const [t] = p.c.tramos, clave = t.id + "+" + p.c.tramos.length;
      vivas.add(clave);
      // Al arrastrar, una portada que se despide puede cruzarse con la que se queda. Se deslizan, no saltan.
      const d = this.deslices.get(t.id) ?? { x: p.x, px: this.px, falta: 0, desde: 0 };
      const queda = d.falta * (1 - Math.min(1, (ahora - d.desde) / DESLIZ_MS)) ** 2;
      if (d.px !== this.px || !arrastre || this.quieto.matches) d.falta = 0;
      else if (Math.abs(p.x - d.x) > celda * 0.25) { d.falta = d.x + queda - p.x; d.desde = ahora; }
      const falta = d.falta && (d.desde === ahora ? d.falta : queda);
      d.x = p.x; d.px = this.px;
      this.deslices.set(t.id, d);
      if (Math.abs(falta) > 0.5) { p.x += falta; p.medio += falta; deslizando = true; } else d.falta = 0;
      let el = this.cubiertas.get(clave);
      if (!el) {
        el = this.cubierta(p.c);
        el.dataset.clave = clave;
        this.cubiertas.set(clave, el);
        this.capaLibros!.append(el);
      }
      const suave = !!foco && !p.c.tramos.some(x => x.libro.id === foco);
      el.classList.toggle("lejano", suave);
      el.classList.toggle("chica", h < 100);
      el.classList.toggle("con-titulo", conTitulo && p.c.tramos.length === 1);
      if (clave === this.nombrada && !conTitulo) nombre = `<span class="nombre" style="left:${(p.medio - a).toFixed(1)}px;top:${(p.top + altoCelda + 5).toFixed(1)}px">${
        p.c.tramos.length > 1 ? "Varios libros" : esc(t.libro.titulo) + (pieDeCubierta(t) ? `<small>${pieDeCubierta(t)}</small>` : "")}</span>`;
      el.style.cssText = `--c:${t.libro.color};--w:${w}px;--h:${h}px;width:${celda}px;height:${altoCelda}px;transform:translate(${(p.x - a).toFixed(1)}px,${p.top.toFixed(1)}px)`;
      hilos += `<path class="${suave ? "lejano" : ""}" d="${hiloDeCubierta(p, pl, a)}" stroke="${tinte(t.libro)}"/>`;
    }
    for (const [clave, el] of this.cubiertas) if (!vivas.has(clave)) {
      // Si tenía el foco, pasa al lienzo: si se perdiera, las teclas dejarían de llegar aquí.
      if (el === document.activeElement) this.el!.focus({ preventScroll: true });
      el.remove();
      this.cubiertas.delete(clave);
    }
    this.hilos!.setAttribute("width", String(b - a));
    this.hilos!.setAttribute("height", String(this.H));
    this.hilos!.innerHTML = hilos;
    this.capaNombre!.innerHTML = nombre;
    if (deslizando) this.pendiente ||= requestAnimationFrame(() => { this.pendiente = 0; if (this.el?.isConnected) this.ponerCubiertas(); });
  }

  private cubierta({ tramos }: Cubierta) {
    const [t] = tramos, el = document.createElement("button");
    el.className = "cubierta" + (tramos.length > 1 ? " mazo" : "") + (t.libro.quitado ? " quitada" : "");
    el.dataset.libro = t.libro.id;
    if (tramos.length > 1) {
      el.dataset.mazo = `${t.desde}:${Math.max(...tramos.map(x => x.hasta))}`;
      el.setAttribute("aria-label", "Varios libros. Acercar para verlos: " + tramos.map(x => x.libro.titulo).join(", "));
    } else {
      el.setAttribute("aria-label", relatoDeTramo(t) + " Abrir su espina.");
    }
    const pie = tramos.length === 1 ? pieDeCubierta(t) : "";
    el.innerHTML = `<span class="dibujo">${imagenDe(t)}</span>` +
      (tramos.length === 1 ? `<span class="titulo-libro">${esc(t.libro.titulo)}${pie ? `<small>${pie}</small>` : ""}</span>` : "");
    return el;
  }

  private cabeza(pl: Plano) {
    const { tramos, desde } = this.h!;
    if (this.pintada[0] > pl.x0) return "";
    const ancho = this.tel ? 150 : 236, izq = (this.tel ? 12 : 18) - this.pintada[0];
    const dentro = `<small>Aquí empieza</small><p><time>${diaCorto(desde)}</time>${esc(tramos[0]?.libro.titulo ?? "")}</p>`;
    return `<div class="cabeza" role="button" tabindex="0" data-cabeza style="left:${izq}px;width:${ancho}px;top:${pl.y0}px;transform:translateY(-50%)">${dentro}</div>`;
  }

  private mandos() {
    const caja = this.lienzo.querySelector<HTMLElement>(".mandos");
    if (!caja) return;
    const h = this.h!, { lejos } = medidas(h, this.W, this.tel), acercado = this.relato || this.px > lejos * 1.01;
    const [a, b] = this.relato ? this.rango : this.aLaVista();
    const hoyFuera = !this.relato && acercado && this.plano!.xHoy > this.izq + this.W;
    const periodo = this.periodoActual();
    const hay = [-1, 1].map(paso => !!vecino(h, periodo, paso));
    const w = this.tel ? 110 : 160, clave = [acercado, this.relato, this.tel, this.foco, hoyFuera, hay, periodo.nivel].join();
    if (caja.dataset.clave === clave) { // lo mismo en otro sitio: basta el nombre y el marco
      if (!acercado) return;
      const donde = caja.querySelector(".donde");
      if (donde) donde.textContent = nombrar(a, b);
      const [x, ancho] = marcoDeMiniatura(h, w, [a, b]), marco = caja.querySelector(".marco")!;
      marco.setAttribute("x", String(x));
      marco.setAttribute("width", String(ancho));
      return;
    }
    caja.dataset.clave = clave;
    const flecha = (paso: number, nombre: string, signo: string, tecla: string) =>
      `<button data-paso="${paso}" aria-label="${nombre}" title="${nombre} (Ctrl + ${tecla})" aria-disabled="${!hay[paso < 0 ? 0 : 1]}">${signo}</button>`;
    const que = { ano: "Año", mes: "Mes", dia: "Día" }[periodo.nivel];
    const conFoco = caja.contains(document.activeElement), foco = conFoco ? (document.activeElement as HTMLElement).dataset : undefined;
    caja.innerHTML = (acercado ? `<div class="paso-cap" role="group" aria-label="Periodos">
        ${flecha(-1, que + " anterior con lecturas", "‹", "←")}
        <button class="mini" title="Volver a toda la historia"><small>Toda la historia</small>${miniaturaHistoria(h, w, [a, b], this.foco)}</button>
        ${flecha(1, que + " siguiente con lecturas", "›", "→")}
      </div>${this.relato ? "" : `<div class="donde" aria-live="polite">${nombrar(a, b)}</div>`}` : "") +
      `<div class="acciones-cap">${hoyFuera ? `<button data-hoy>Hoy</button>` : ""}
        <div class="modo-cap" role="group" aria-label="Vista">
          <button data-como="espina" aria-pressed="${!this.relato}" class="${this.relato ? "" : "activo"}">Espina</button>
          <button data-como="leer" aria-pressed="${this.relato}" class="${this.relato ? "activo" : ""}">Leer</button>
        </div></div>`;
    if (conFoco) (caja.querySelector<HTMLElement>(foco!.paso ? `[data-paso="${foco!.paso}"]` : foco!.como ? `[data-como="${foco!.como}"]` : ".nada") ??
      this.lienzo.querySelector<HTMLElement>(".abierto, .leer"))?.focus({ preventScroll: true });
  }

  // ——— Moverse ———

  private periodoActual(): Periodo {
    const [a, b] = this.relato ? this.rango : this.aLaVista();
    const dias = this.h!.escala.u(b) - this.h!.escala.u(a);
    const nivel: Nivel = dias < 2 ? "dia" : dias < 60 && b - a < 62 ? "mes" : "ano";
    return periodoDe(nivel, (a + b) / 2);
  }

  /** Va a otro sitio y recuerda este, para que «atrás» vuelva aquí mismo. */
  private ir(hasta: Sitio, recordar = true) {
    this.cerrarFicha();
    if (recordar) { this.recordar(); this.pila.push(this.sitio); }
    if (hasta === TODO) this.pila = [];
    const h = this.h!, px2 = this.pxDe(hasta), px1 = this.px;
    const c1 = h.escala.u(this.tiempoEn(this.W / 2)), c2 = hasta.dias ? h.escala.u(hasta.centro) : (this.W / 2 - this.plano!.x0) / px2;
    const dura = this.quieto.matches ? 0 : 300, inicio = performance.now();
    cancelAnimationFrame(this.animacion);
    const paso = (ahora: number) => {
      const k = dura ? Math.min(1, Math.max(0, ahora - inicio) / dura) : 1, s = 1 - (1 - k) ** 3;
      this.px = px1 * (px2 / px1) ** s;
      this.enGesto = true;
      this.reacomodar();
      // El centro viaja al ritmo del acercamiento: así el punto de llegada no se sale por un lado.
      const f = Math.abs(px2 / px1 - 1) < 0.01 ? s : (1 / this.px - 1 / px1) / (1 / px2 - 1 / px1);
      this.mover(this.plano!.x0 + (c1 + (c2 - c1) * f) * this.px - this.W / 2);
      if (k < 1) this.animacion = requestAnimationFrame(paso);
    };
    paso(inicio);
  }

  private irAPeriodo(p: Periodo) { this.ir(this.sitioDePeriodo(p)); }

  /** De un día se enseña el rato en que se escribió: lo demás estaría en blanco. */
  private sitioDePeriodo({ nivel, desde, hasta }: Periodo): Sitio {
    const suyas = nivel === "dia" ? this.h!.puntos.filter(p => p.t >= desde && p.t < hasta) : [];
    if (!suyas.length) return this.sitioDe(desde, hasta);
    const a = suyas[0].t, b = suyas.at(-1)!.t, falta = Math.max(0.02, (0.25 - (b - a)) / 2);
    return this.sitioDe(a - falta, b + falta, 0.8);
  }

  private pasar(paso: number) {
    const otro = vecino(this.h!, this.periodoActual(), paso);
    if (!otro) return;
    if (this.relato) {
      this.rango = [otro.desde, otro.hasta - 0.001];
      this.sitio = this.sitioDePeriodo(otro);
      this.leer();
    } else {
      this.cerrarFicha();
      this.ir(this.sitioDePeriodo(otro), false);
    }
    this.lienzo.querySelector<HTMLElement>(`[data-paso="${paso}"]`)?.focus({ preventScroll: true });
  }

  /** Un paso atrás. Lo comparten Esc y el botón Atrás de Android. */
  retroceder() {
    if (this.desplegada) return this.cerrarFicha();
    if (this.relato) return this.aEspina();
    const antes = this.pila.pop();
    if (antes) this.ir(antes, false); else this.acciones.salir();
  }

  private tecla(ev: KeyboardEvent) {
    ev.stopPropagation();
    const destino = ev.target as HTMLElement;
    if (ev.key === "Escape") { ev.preventDefault(); this.retroceder(); }
    else if ((ev.key === "Enter" || ev.key === " ") && destino.matches('[role="button"]')) { ev.preventDefault(); destino.click(); }
    else if (ev.ctrlKey && ["ArrowLeft", "ArrowRight"].includes(ev.key)) { ev.preventDefault(); this.pasar(ev.key === "ArrowLeft" ? -1 : 1); }
    else if (this.relato || !this.plano) return;
    else if (["+", "=", "-"].includes(ev.key)) { ev.preventDefault(); this.acercar(this.px * (ev.key === "-" ? 1 / 1.4 : 1.4), this.W / 2); }
    else if (ev.key === "0") { ev.preventDefault(); this.ir(TODO); }
    else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) {
      // Las flechas mueven la espina también con el foco en una portada.
      ev.preventDefault();
      this.cerrarFicha();
      this.mover(ev.key === "Home" ? 0 : ev.key === "End" ? this.plano.ancho : this.izq + (ev.key === "ArrowLeft" ? -1 : 1) * this.W * 0.12);
    }
  }

  private tocar(el: Element) {
    const dato = (nombre: string) => el.closest<HTMLElement>(`[data-${nombre}]`)?.getAttribute("data-" + nombre) ?? undefined;
    if (el.closest(".volver-cajon")) return this.acciones.salir();
    if (this.desplegada) {
      const libro = dato("ver");
      if (libro) return this.acciones.abrirLibro(libro, dato("ver-nota"));
      if (!el.closest(".desplegada") || el.closest(".cerrar")) this.cerrarFicha();
      return;
    }
    if (el.closest(".mini")) { this.foco = undefined; this.relato = false; if (!this.el?.isConnected) { this.sitio = TODO; this.pila = []; return this.dibujar(); } return this.ir(TODO); }
    if (el.closest("[data-hoy]")) return this.irAPeriodo(periodoDe("mes", this.h!.hoy));
    const paso = dato("paso");
    if (paso) return this.pasar(Number(paso));
    const modo = dato("como");
    if (modo) return modo === "leer" ? this.aLeer() : this.aEspina();
    const entrada = dato("entrada");
    if (entrada) return this.aEspina(entrada);
    const mazo = dato("mazo");
    if (mazo) { const [a, b] = mazo.split(":").map(Number); return this.ir(this.sitioDe(a, b, 0.6)); }
    const cubierta = el.closest<HTMLElement>(".cubierta, .hito");
    if (cubierta) return this.acciones.abrirLibro(cubierta.dataset.libro!);
    const nota = dato("nota");
    if (nota) return this.desplegar(nota);
    const mas = dato("mas");
    if (mas) return this.irADia(Number(mas));
    if (el.closest("[data-cabeza]")) return this.irAPeriodo(periodoDe("mes", this.h!.desde));
    const periodo = dato("periodo");
    if (periodo) {
      const [nivel, desde] = periodo.split(":");
      const p = periodoDe(nivel as Nivel, Number(desde) + 0.01);
      // Un día que ya llena la pantalla no puede acercarse más: se lee.
      return nivel === "dia" && this.W / this.px < 1.2 ? this.aLeer([p.desde, p.hasta - 0.001]) : this.irAPeriodo(p);
    }
  }

  /** Un día con más notas de las que caben: primero se acerca; si ya está cerca, se lee entero. */
  private irADia(dia: number) {
    if (this.W / this.px > 1.2) this.irAPeriodo(periodoDe("dia", dia + 0.01));
    else this.aLeer([dia, dia + 0.999]);
  }

  // ——— La ficha desplegada ———

  private desplegar(id: string) {
    const p = this.h!.puntos.find(x => x.nota.id === id);
    if (!p) return;
    const desde = this.lienzo.querySelector<HTMLElement>(`[data-nota="${CSS.escape(id)}"]`);
    this.mostrarHoja(`<span class="de-libro">${imagenDe({ libro: p.libro })}<span class="q-libro">${esc(p.libro.titulo)}<small>${diaEntero(p.t)}</small></span></span>` +
      notaEntera(p, "hoja"), `<button class="ir" data-ver="${esc(p.libro.id)}" data-ver-nota="${esc(id)}">Verla en su libro</button>`, desde);
  }

  private mostrarHoja(dentro: string, accion: string, desde?: HTMLElement | null) {
    this.cerrarFicha();
    const hoja = document.createElement("div");
    hoja.className = "ficha-cita desplegada en-historia";
    hoja.setAttribute("role", "dialog");
    hoja.innerHTML = dentro + `<div class="acciones"><button class="cerrar">Cerrar</button>${accion}</div>`;
    const ancho = Math.min(this.tel ? 380 : 470, this.W - 40);
    const x = desde?.isConnected ? parseFloat(desde.style.left) + this.pintada[0] - this.izq + desde.offsetWidth / 2 : this.W / 2;
    hoja.style.width = ancho + "px";
    hoja.style.left = Math.max(12, Math.min(this.W - ancho - 12, x - ancho / 2)) + "px";
    this.lienzo.classList.add("con-hoja");
    this.lienzo.append(hoja);
    const situar = () => { hoja.style.top = Math.max(8, (this.H - hoja.offsetHeight) / 2) + "px"; };
    situar();
    void this.letra.colocar(hoja, id => this.h!.puntos.find(p => p.nota.id === id)?.nota).then(situar);
    hoja.querySelector<HTMLElement>(".ir, .cerrar")!.focus({ preventScroll: true });
    this.desplegada = { cerrar: () => {
      hoja.remove();
      this.lienzo.classList.remove("con-hoja");
      if (desde?.isConnected) desde.focus({ preventScroll: true }); else this.el?.focus({ preventScroll: true });
    } };
  }

  private cerrarFicha() {
    const d = this.desplegada;
    this.desplegada = undefined;
    d?.cerrar();
  }

  // ——— Leer: el mismo rato, contado ———

  private rango: [Momento, Momento] = [0, 0];

  private aLeer(rango?: [Momento, Momento]) {
    if (this.relato) return;
    cancelAnimationFrame(this.animacion); // a mitad de camino, se queda donde va
    this.recordar();
    const { lejos } = medidas(this.h!, this.W, this.tel);
    this.rango = rango ?? (this.px <= lejos * 1.01 ? [this.h!.desde, this.h!.hoy] : this.aLaVista());
    this.relato = true;
    this.leer();
  }

  private aEspina(notaId?: string) {
    this.relato = false;
    const p = notaId && this.h!.puntos.find(x => x.nota.id === notaId);
    if (p) this.sitio = { centro: p.t, dias: this.tel ? 5 : 7 };
    this.dibujar();
    if (p) this.desplegar(p.nota.id);
  }

  private leer() {
    const h = this.h!, [a, b] = this.rango;
    const dias = new Map<number, { abre: Tramo[]; cierra: Tramo[]; notas: Punto[] }>();
    const de = (t: Momento) => dias.get(Math.floor(t)) ?? dias.set(Math.floor(t), { abre: [], cierra: [], notas: [] }).get(Math.floor(t))!;
    for (const t of h.tramos) {
      if (t.desde >= Math.floor(a) && t.desde <= b) de(t.desde).abre.push(t);
      if (t.final === "terminado" && t.hasta - 1 >= Math.floor(a) && t.hasta - 1 <= b) de(t.hasta - 1).cierra.push(t);
    }
    for (const p of h.puntos) if (p.t >= Math.floor(a) && p.t <= Math.ceil(b)) de(p.t).notas.push(p);
    const linea = (t: Tramo, frase: string) => `<button class="hito" data-libro="${esc(t.libro.id)}">${imagenDe(t)}<span>${frase} <i>${esc(t.libro.titulo)}</i></span></button>`;
    const frase = { primera: "Empezaste", retomado: "Volviste a", releido: "Empezaste otra vez" };
    const html = [...dias].sort((x, y) => x[0] - y[0]).map(([dia, d]) => `<section>
      ${Math.floor(a) === Math.floor(b) ? "" : `<h3>${diaEntero(dia)}</h3>`}
      ${d.abre.map(t => linea(t, frase[t.origen])).join("")}
      ${d.notas.map((p, i) => `<button class="entrada ${p.nota.tipo === "subrayado" ? "subrayado" : "margen"}" data-entrada="${esc(p.nota.id)}">
        <span class="pag"></span><span class="cuerpo">${d.notas[i - 1]?.libro !== p.libro ? `<span class="rotulo de">${esc(p.libro.titulo)}</span>` : ""}${notaEntera(p, "leer")}</span></button>`).join("")}
      ${d.cierra.map(t => linea(t, "Terminaste")).join("")}</section>`).join("");
    this.lienzo.innerHTML = `<div class="leer en-historia" tabindex="0"><div class="col"><h2>${nombrar(a, b)}</h2>${html || "<p>Aquí no hay lecturas.</p>"}</div></div><div class="mandos"></div>`;
    this.mandos();
    // La letra se recorta cuando su día se acerca a la pantalla: un año entero puede tener cientos.
    const lector = this.lienzo.querySelector<HTMLElement>(".leer")!;
    const vigia = new IntersectionObserver(vistos => {
      for (const v of vistos) if (v.isIntersecting) {
        vigia.unobserve(v.target);
        void this.letra.colocar(v.target, id => h.puntos.find(p => p.nota.id === id)?.nota);
      }
    }, { root: lector, rootMargin: "400px" });
    lector.querySelectorAll("section").forEach(s => vigia.observe(s));
    lector.focus({ preventScroll: true });
  }
}

/** La portada, o una ficha con el título si no la hay: como en la biblioteca. */
export function imagenDe({ libro }: { libro: Tramo["libro"] }) {
  return libro.portada ? `<img src="${libro.portada}" alt="" draggable="false" decoding="async">`
    : `<span class="sin-portada" style="--c:${libro.color}">${esc(libro.titulo)}</span>`;
}

export { nivelDe };

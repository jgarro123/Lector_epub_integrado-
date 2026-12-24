// La historia lectora en pantalla (docs/historia-lectora.md, etapa 1): todos los libros en una espina que
// se acerca, se arrastra y se gira igual que la de un libro. Tocar una portada abre la espina de ese libro.
// Es un diálogo a pantalla completa: al volver de una espina sigue donde estaba, sin rehacerse.
import { cargarMarcaTerminado, listarLecturas, listarLibros, listarNotas, listarRecuerdos } from "./almacen";
import { acomodar, marcoDeMiniatura, medidas, situarCubiertas, type Cubierta, type Plano } from "./core/acomodo-historia";
import { seMuestra } from "./core/fichero";
import { construirHistoria, diaCorto, nombrar, periodoDe, relatoDe, senal, SIN_NOMBRE, vecino, type Historia, type LibroLeido,
  type Momento, type Nivel, type Periodo } from "./core/historia";
import type { Nota } from "./core/notas";
import { hiloDeCubierta, miniaturaHistoria, pintarVentana, tinte, tituloDe } from "./historia-svg";
import { lienzoLibre } from "./lienzo-libre";
import { MedidaHistoria } from "./medida-historia";
import { tenderLamina } from "./pantalla-girada";

export interface AccionesHistoria {
  /** Abre la espina de ese libro encima de la historia. No es leer: no debe cambiar nada guardado. */
  abrirEspina(libroId: string): void;
  /** Se pidió volver mientras el libro aún se abría. */
  cancelar(): void;
  alSalir(): void;
  conTinta(nota: Nota): boolean;
}

/** Dónde se está mirando, sin píxeles: vale aunque gire la pantalla o llegue una lectura nueva. */
interface Sitio { centro: Momento; dias: number } // cuántos días con historia caben a lo ancho. 0: todos
const TODO: Sitio = { centro: 0, dias: 0 };

const AVISO_GIRAR_MS = 4000;
const DESLIZ_MS = 260;
const SOSTENER_MS = 420;
const PASO_TECLA = 1.4;
const URLS_GUARDADAS = 80;

export class PantallaHistoria {
  private dialogo = document.querySelector<HTMLDialogElement>("#historia")!;
  private lamina = this.dialogo.querySelector<HTMLElement>(".pantalla")!;
  private lienzo = this.dialogo.querySelector<HTMLElement>(".lienzo")!;
  private girar = this.dialogo.querySelector<HTMLElement>(".girar")!;
  private medida = new MedidaHistoria();
  private portadas = new Portadas();
  private quieto = matchMedia("(prefers-reduced-motion: reduce)");
  private h?: Historia;
  private resumen = "";
  private cargando: Promise<void> = Promise.resolve(); // la primera lectura, al entrar
  private abriendo?: string; // el libro cuya espina se está preparando
  private esperaGirar?: ReturnType<typeof setTimeout>;

  // La vista: lo que mide un día, cuánto se ha desplazado y a dónde se vuelve con «atrás».
  private tel = false;
  private W = 0;
  private H = 0;
  private px = 0;
  private izq = 0;
  private sitio: Sitio = TODO;
  private pila: Sitio[] = [];
  private plano?: Plano;
  private animacion = 0;
  private pendiente = 0;

  // Lo dibujado: las notas y los tramos se rehacen por ventanas; las portadas solo se mueven.
  private el?: HTMLElement;
  private capas!: { mundo: HTMLElement; ventana: HTMLElement; fondo: HTMLElement; hilos: SVGElement; libros: HTMLElement; nombre: HTMLElement };
  private pintada: [number, number] = [0, 0];
  private enGesto = false;
  private esperaQuieto?: ReturnType<typeof setTimeout>;
  private cubiertas = new Map<string, HTMLElement>();
  private deslices = new Map<string, { x: number; px: number; falta: number; desde: number }>();
  private ultimaIzq = 0;

  // El libro que se señala con el ratón o manteniendo tocada su portada.
  private sobre?: string;
  private nombrada?: string;
  private punteroSeMovio = false;
  private soltarEspera = () => {};

  constructor(private acciones: AccionesHistoria) {
    this.dialogo.onkeydown = ev => this.tecla(ev);
    this.dialogo.oncancel = ev => {
      ev.preventDefault();
      this.retroceder();
    };
    this.dialogo.onclick = ev => this.tocar(ev.target as Element);
    this.dialogo.querySelector<HTMLElement>(".titulo")!.addEventListener("click", ev => this.medida.alTocarTitulo(ev.target as HTMLElement));
    let espera = 0;
    window.addEventListener("resize", () => {
      clearTimeout(espera);
      if (this.dialogo.open) espera = window.setTimeout(() => {
        if (!this.dialogo.open) return;
        this.recordar();
        this.dibujar();
      }, 80);
    });
    // Se sigue al puntero también con la historia cerrada: al volver de un libro puede estar quieto sobre
    // otra portada, y el navegador avisa de lo que queda debajo aunque nadie lo mueva.
    let puntero: string | undefined;
    for (const tipo of ["pointerdown", "pointermove"] as const) window.addEventListener(tipo, ev => {
      const donde = ev.clientX + "," + ev.clientY;
      this.punteroSeMovio = puntero !== undefined && donde !== puntero;
      puntero = donde;
    }, { capture: true, passive: true });
  }

  get abierta() {
    return this.dialogo.open;
  }

  /** Desde su pestaña. `volver`: la pestaña en la que se estaba, para el botón. */
  async entrar(volver: string) {
    if (this.abierta) return;
    this.sitio = TODO;
    this.pila = [];
    this.dialogo.querySelector(".volver-cajon")!.textContent = volver;
    this.lienzo.replaceChildren();
    this.dialogo.showModal();
    this.girar.hidden = false;
    clearTimeout(this.esperaGirar);
    this.esperaGirar = setTimeout(() => { this.girar.hidden = true; }, AVISO_GIRAR_MS);
    tenderLamina(this.dialogo, this.lamina);
    this.medida.empezar();
    try {
      await (this.cargando = this.leerLoGuardado());
    } catch (error) {
      console.error("No se pudo leer la historia", error);
      this.lienzo.innerHTML = '<p class="preparando" role="status">No se pudo leer tu historia. Vuelve a intentarlo.</p>';
      return;
    }
    if (!this.abierta) return;
    this.dibujar();
    this.medida.lista();
  }

  /** Llegaron cambios (otro dispositivo, un libro quitado). Solo se redibuja si cambia algo que se vea. */
  async actualizar() {
    // Lo que llega mientras se lee por primera vez puede no haber entrado en esa lectura.
    await this.cargando.catch(() => undefined);
    if (!this.abierta || !this.h) return;
    const antes = this.resumen;
    await this.leerLoGuardado();
    if (!this.abierta || antes === this.resumen) return;
    const libro = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".cubierta")?.dataset.libro;
    this.recordar();
    this.dibujar();
    if (libro) this.enfocar(libro);
  }

  /** La espina del libro ya está encima. */
  espinaLista() {
    this.terminarAviso();
  }

  /** Se cerró la espina del libro: la historia sigue como estaba, con el foco en su portada. */
  volverDe(libroId: string) {
    this.terminarAviso();
    this.enfocar(libroId);
  }

  noSePudo(motivo: string) {
    this.terminarAviso();
    this.avisar(motivo);
  }

  /** Se va a un lugar del libro. Lo que se estaba mirando se guarda para reabrir(). */
  esconder() {
    if (!this.abierta) return;
    this.recordar();
    this.soltar();
    this.dialogo.close();
  }

  /** Vuelve de la página de un libro al mismo punto y acercamiento. */
  async reabrir(libroId: string) {
    if (this.abierta || !this.h) return;
    this.terminarAviso();
    this.dialogo.showModal();
    this.girar.hidden = true;
    await this.leerLoGuardado().catch(error => console.error("No se pudo actualizar la historia", error));
    if (!this.abierta) return;
    this.dibujar();
    this.enfocar(libroId);
  }

  private salir() {
    if (!this.abierta) return;
    this.soltar();
    cancelAnimationFrame(this.animacion);
    clearTimeout(this.esperaGirar);
    clearTimeout(this.esperaQuieto);
    this.medida.guardar();
    this.dialogo.close();
    this.h = this.plano = this.el = undefined;
    this.resumen = "";
    this.cubiertas.clear();
    this.deslices.clear();
    this.lienzo.replaceChildren();
    this.portadas.vaciar();
    this.acciones.alSalir();
  }

  /** Un paso atrás. Lo comparten Esc y el botón Atrás de Android. */
  retroceder(): boolean {
    if (!this.abierta) return false;
    if (this.abriendo) {
      const libro = this.abriendo;
      this.terminarAviso();
      this.acciones.cancelar();
      this.enfocar(libro);
      return true;
    }
    if (this.quitarAviso()) return true;
    const antes = this.pila.pop();
    if (antes) this.ir(antes, false); else this.salir();
    return true;
  }

  // ——— Los datos ———

  private async leerLoGuardado() {
    // Las portadas llegan como referencias: el navegador no lee la imagen hasta que se pone en pantalla.
    const [libros, recuerdos, lecturas, notas] = await Promise.all([listarLibros(), listarRecuerdos(), listarLecturas(), listarNotas()]);
    const quitados = await Promise.all(recuerdos.map(async r =>
      ({ ...r, quitado: true, terminadoEn: (await cargarMarcaTerminado(r.libroId))?.terminadoEn })));
    const todos: LibroLeido[] = [...libros.map(l => ({ ...l, quitado: false })), ...quitados];
    const ahora = new Date();
    this.h = construirHistoria({ libros: todos, lecturas, notas: notas.filter(n => seMuestra(n, this.acciones.conTinta(n))), ahora });
    const { hoy, temporadas, puntos } = this.h;
    this.resumen = JSON.stringify([hoy, temporadas.map(({ id, hasta, final, terminadoEl, dias, libro: { titulo, color, portada, quitado } }) =>
      [id, hasta, final, terminadoEl, dias.length, titulo, color, portada?.size, quitado]), puntos.map(p => [p.nota.id, p.nota.color, p.nota.tipo])]);
  }

  // ——— Medidas y sitio ———

  /** El sitio en el que un rato de la historia ocupa casi toda la pantalla. */
  private sitioDe(a: Momento, b: Momento, cuanto = 0.88): Sitio {
    const { escala, desde, hoy } = this.h!;
    const s1 = escala.sitio(Math.max(a, desde)), s2 = Math.max(s1 + 0.4, escala.sitio(Math.min(b, hoy)));
    return { centro: escala.momento((s1 + s2) / 2), dias: (s2 - s1) / cuanto };
  }

  private pxDe({ dias }: Sitio) {
    const { lejos, cerca } = medidas(this.h!, this.W, this.tel);
    return dias ? Math.max(lejos, Math.min(cerca, this.W / dias)) : lejos;
  }

  private recordar() {
    if (!this.plano || !this.el?.isConnected) return;
    this.sitio = this.plano.acercado ? { centro: this.momentoEn(this.W / 2), dias: this.W / this.px } : TODO;
  }

  private momentoEn(x: number): Momento {
    const { escala } = this.h!;
    return escala.momento(Math.max(0, Math.min(escala.total, (this.izq + x - this.plano!.x0) / this.px)));
  }

  /** Lo que se está viendo, de una punta a la otra. */
  private aLaVista(): [Momento, Momento] {
    const orilla = this.W * 0.07, desde = this.momentoEn(orilla);
    return [desde, Math.max(desde, this.momentoEn(this.W - orilla) - 0.01)];
  }

  // ——— Dibujar ———

  private dibujar() {
    const h = this.h;
    if (!h) return;
    const { W, tel } = tenderLamina(this.dialogo, this.lamina);
    this.W = W;
    this.tel = tel;
    this.H = this.lienzo.clientHeight;
    this.soltar();
    this.cubiertas.clear();
    this.deslices.clear();
    if (!h.temporadas.length) {
      this.el = this.plano = undefined;
      this.lienzo.innerHTML = `<div class="vacio-msg" style="left:50%; width:min(520px, 80%); top:36%">Tu historia crece con lo que leas.<br>Cada libro dejará aquí su portada, y cada nota, una barra.</div>`;
      return;
    }
    this.px = this.pxDe(this.sitio);
    const el = this.el = document.createElement("div");
    el.className = "abierto todo";
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Tus libros en el tiempo. Las flechas la recorren; más y menos la acercan y la alejan.");
    el.innerHTML = `<div class="mundo"><div class="ventana"><div class="capa-fondo"></div><svg class="hilos" aria-hidden="true"></svg>` +
      `<div class="capa-libros"></div><div class="capa-nombre" aria-hidden="true"></div></div></div>`;
    const capa = <T extends Element>(clase: string) => el.querySelector<T>("." + clase)!;
    this.capas = { mundo: capa("mundo"), ventana: capa("ventana"), fondo: capa("capa-fondo"), hilos: capa("hilos"), libros: capa("capa-libros"), nombre: capa("capa-nombre") };
    const mandos = document.createElement("div");
    mandos.className = "mandos";
    this.lienzo.replaceChildren(el, mandos);
    this.reacomodar();
    this.mover(this.sitio.dias ? this.plano!.X(this.sitio.centro) - this.W / 2 : 0);
    this.escuchar(el);
    el.focus({ preventScroll: true });
  }

  private escuchar(el: HTMLElement) {
    el.addEventListener("scroll", () => {
      // El navegador redondea. Si el movimiento es nuestro, vale lo que ya teníamos.
      if (Math.abs(el.scrollLeft - this.izq) > 1) {
        this.izq = el.scrollLeft;
        this.soltar();
      }
      this.pendiente ||= requestAnimationFrame(() => {
        this.pendiente = 0;
        if (el.isConnected && this.plano) this.refrescar();
      });
    }, { passive: true });
    lienzoLibre(el, () => this.dialogo.classList.contains("vertical"), (factor, en) => {
      cancelAnimationFrame(this.animacion);
      this.acercar(this.px * factor, en.x);
    });
    el.ondblclick = ev => {
      if (!(ev.target as Element).closest(".cubierta, .cabeza")) this.ir(TODO);
    };

    // Pasar el ratón por una portada, o mantenerla tocada, dice qué libro es y destaca lo suyo.
    const portadaDe = (ev: Event) => (ev.target as Element).closest<HTMLElement>(".cubierta") ?? undefined;
    el.addEventListener("pointermove", ev => {
      if (ev.pointerType === "mouse" && !ev.buttons && this.punteroSeMovio) this.destacar(portadaDe(ev));
    });
    el.addEventListener("pointerleave", ev => { if (ev.pointerType === "mouse") this.destacar(); });
    let espera = 0, sostenida = false;
    el.addEventListener("pointerdown", ev => {
      clearTimeout(espera);
      sostenida = false;
      if (ev.pointerType === "mouse") return;
      this.destacar();
      const portada = portadaDe(ev);
      if (portada && ev.isPrimary) espera = window.setTimeout(() => {
        sostenida = true;
        this.destacar(portada);
      }, SOSTENER_MS);
    });
    for (const fin of ["pointerup", "pointercancel"]) el.addEventListener(fin, () => clearTimeout(espera));
    this.soltarEspera = () => clearTimeout(espera);
    // Mantenerla tocada es preguntar, no abrir.
    el.addEventListener("click", ev => {
      if (!sostenida || !ev.detail) return;
      sostenida = false;
      ev.stopPropagation();
    }, true);
    el.addEventListener("contextmenu", ev => { if (portadaDe(ev)) ev.preventDefault(); });
    el.addEventListener("focusin", ev => {
      const portada = portadaDe(ev);
      if (portada?.matches(":focus-visible")) this.nombrar(portada);
    });
    el.addEventListener("focusout", () => this.nombrar());
  }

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
    if (clave === this.nombrada || !this.plano) return;
    this.nombrada = clave;
    this.ponerCubiertas();
  }

  /** Al mover o acercar se deja de señalar: el libro puede quedar fuera, y todo lo demás se vería desvaído. */
  private soltar() {
    this.soltarEspera();
    this.nombrada = undefined;
    if (!this.sobre) return;
    this.sobre = undefined;
    this.pintada = [0, 0];
  }

  /** Las cuentas de toda la historia. Solo cuando cambia el acercamiento o la pantalla. */
  private reacomodar() {
    this.plano = acomodar(this.h!, this.px, this.W, this.H, this.tel);
    this.capas.mundo.style.width = this.plano.ancho + "px";
    this.capas.mundo.style.height = this.H + "px";
    this.pintada = [0, 0];
  }

  private mover(x: number) {
    this.soltar();
    this.izq = Math.max(0, Math.min(this.plano!.ancho - this.W, x));
    this.el!.scrollLeft = this.izq;
    this.refrescar();
  }

  private acercar(px: number, x: number) {
    if (!this.plano) return;
    const { lejos, cerca } = medidas(this.h!, this.W, this.tel);
    const nuevo = Math.max(lejos, Math.min(cerca, px));
    if (Math.abs(nuevo - this.px) < 1e-6) return;
    const sitio = (this.izq + x - this.plano.x0) / this.px;
    this.px = nuevo;
    this.enGesto = true;
    this.reacomodar();
    this.mover(this.plano.x0 + sitio * nuevo - x);
  }

  /** Tras cada movimiento. El fondo se rehace solo si la vista se sale de lo ya pintado. */
  private refrescar() {
    const empieza = performance.now(), pl = this.plano!, a = this.izq, b = a + this.W;
    if (a < this.pintada[0] || b > this.pintada[1] || !this.pintada[1]) {
      // En pleno gesto se pinta solo lo que se ve. Al parar, también los lados, para arrastrar sin huecos.
      const margen = this.W * (this.enGesto ? 0.03 : 0.6);
      this.pintada = [Math.max(0, a - margen), Math.min(pl.ancho, b + margen)];
      const conFoco = this.capas.fondo.contains(document.activeElement);
      this.capas.fondo.innerHTML = pintarVentana(this.h!, pl, this.pintada[0], this.pintada[1], this.sobre) + this.cabeza(pl);
      if (conFoco) this.el!.focus({ preventScroll: true });
      this.capas.ventana.style.left = this.pintada[0] + "px";
      if (this.enGesto) this.esperarQuietud();
    }
    this.ponerCubiertas();
    this.ponerMandos();
    this.medida.paso(performance.now() - empieza);
  }

  private esperarQuietud() {
    clearTimeout(this.esperaQuieto);
    this.esperaQuieto = setTimeout(() => {
      this.enGesto = false;
      if (!this.el?.isConnected || !this.plano) return;
      this.pintada = [0, 0];
      this.refrescar();
    }, 90);
  }

  // Las portadas no se rehacen, se mueven: volver a crear una imagen la haría parpadear.
  private ponerCubiertas() {
    const pl = this.plano!, [a, b] = this.pintada, { w, h, celda, altoCelda, conTitulo } = pl.cubiertas;
    const vivas = new Set<string>(), ahora = performance.now();
    const arrastre = Math.abs(this.izq - this.ultimaIzq) < this.W * 0.15;
    this.ultimaIzq = this.izq;
    let hilos = "", nombre = "", deslizando = false;
    for (const p of situarCubiertas(pl, this.izq)) {
      const { temporadas } = p.cubierta, [t] = temporadas;
      if (p.x + celda < a || p.x > b) {
        this.deslices.delete(t.id);
        continue;
      }
      const clave = t.id + "+" + temporadas.length;
      vivas.add(clave);
      // Al arrastrar, una portada que se despide puede cruzarse con la que se queda. Se deslizan, no saltan.
      const d = this.deslices.get(t.id) ?? { x: p.x, px: this.px, falta: 0, desde: 0 };
      const queda = d.falta * (1 - Math.min(1, (ahora - d.desde) / DESLIZ_MS)) ** 2;
      let falta = queda;
      if (d.px !== this.px || !arrastre || this.quieto.matches) falta = d.falta = 0;
      else if (Math.abs(p.x - d.x) > celda * 0.25) {
        falta = d.falta = d.x + queda - p.x;
        d.desde = ahora;
      }
      d.x = p.x;
      d.px = this.px;
      this.deslices.set(t.id, d);
      if (Math.abs(falta) > 0.5) {
        p.x += falta;
        p.medio += falta;
        deslizando = true;
      } else d.falta = 0;

      let el = this.cubiertas.get(clave);
      if (!el) {
        el = this.crearCubierta(p.cubierta, clave);
        this.cubiertas.set(clave, el);
        this.capas.libros.append(el);
      }
      const lejano = !!this.sobre && !temporadas.some(x => x.libro.libroId === this.sobre);
      el.classList.toggle("lejano", lejano);
      el.classList.toggle("chica", h < 100);
      el.classList.toggle("con-titulo", conTitulo && temporadas.length === 1);
      el.style.cssText = `--w:${w}px;--h:${h}px;width:${celda}px;height:${altoCelda}px;transform:translate(${(p.x - a).toFixed(1)}px,${p.top.toFixed(1)}px)`;
      hilos += `<path class="${lejano ? "lejano" : ""}" d="${hiloDeCubierta(p, pl, a)}" stroke="${tinte(t.libro)}"/>`;
      if (clave === this.nombrada && !conTitulo) {
        nombre = `<span class="nombre" style="left:${(p.medio - a).toFixed(1)}px;top:${(p.top + altoCelda + 5).toFixed(1)}px">${
          temporadas.length > 1 ? "Varios libros" : tituloDe(t.libro) || SIN_NOMBRE}${temporadas.length === 1 && senal(t) ? `<small>${senal(t)}</small>` : ""}</span>`;
      }
    }
    for (const [clave, el] of this.cubiertas) if (!vivas.has(clave)) {
      // Si tenía el foco, pasa al lienzo: si se perdiera, las teclas dejarían de llegar aquí.
      if (el === document.activeElement) this.el!.focus({ preventScroll: true });
      el.remove();
      this.cubiertas.delete(clave);
    }
    this.capas.hilos.setAttribute("width", String(Math.round(b - a)));
    this.capas.hilos.setAttribute("height", String(this.H));
    this.capas.hilos.innerHTML = hilos;
    this.capas.nombre.innerHTML = nombre;
    if (deslizando) this.pendiente ||= requestAnimationFrame(() => {
      this.pendiente = 0;
      if (this.el?.isConnected && this.plano) this.ponerCubiertas();
    });
  }

  private crearCubierta({ temporadas }: Cubierta, clave: string) {
    const [t] = temporadas, { libro } = t, mazo = temporadas.length > 1;
    const el = document.createElement("button");
    el.className = "cubierta" + (mazo ? " mazo" : "") + (libro.quitado ? " quitada" : "");
    el.dataset.clave = clave;
    el.dataset.libro = libro.libroId;
    if (mazo) {
      el.dataset.mazo = `${t.desde}:${Math.max(...temporadas.map(x => x.hasta))}`;
      el.setAttribute("aria-label", "Varios libros. Acercar para verlos: " + temporadas.map(x => x.libro.titulo || SIN_NOMBRE).join(", "));
    } else el.setAttribute("aria-label", relatoDe(t) + (libro.quitado ? "" : " Abrir su espina."));

    const dibujo = document.createElement("span");
    dibujo.className = "dibujo";
    dibujo.style.setProperty("--c", tinte(libro));
    const url = this.portadas.url(libro);
    if (url) {
      const img = document.createElement("img");
      img.decoding = "async";
      img.alt = "";
      img.draggable = false;
      img.src = url;
      dibujo.append(img);
    } else {
      const ficha = document.createElement("span");
      ficha.className = "sin-portada";
      ficha.textContent = libro.titulo;
      dibujo.append(ficha);
    }
    el.append(dibujo);
    if (!mazo) {
      const titulo = document.createElement("span");
      titulo.className = "titulo-libro";
      titulo.textContent = libro.titulo || SIN_NOMBRE;
      if (senal(t)) {
        const pie = document.createElement("small");
        pie.textContent = senal(t);
        titulo.append(pie);
      }
      el.append(titulo);
    }
    return el;
  }

  private cabeza(pl: Plano) {
    if (this.pintada[0] > pl.x0) return "";
    const { temporadas, desde } = this.h!, ancho = this.tel ? 150 : 236;
    return `<div class="cabeza" role="button" tabindex="0" data-cabeza style="left:${(this.tel ? 12 : 18) - this.pintada[0]}px; width:${ancho}px; top:${pl.y0}px; transform:translateY(-50%)">` +
      `<small>Aquí empieza</small><p><time>${diaCorto(desde)}</time>${tituloDe(temporadas[0].libro) || SIN_NOMBRE}</p></div>`;
  }

  private ponerMandos() {
    const caja = this.lienzo.querySelector<HTMLElement>(".mandos");
    if (!caja) return;
    const h = this.h!, { acercado, xHoy } = this.plano!, ver = this.aLaVista(), periodo = this.periodoActual();
    const hay = [-1, 1].map(paso => !!vecino(h, periodo, paso as -1 | 1));
    const hoyFuera = acercado && xHoy > this.izq + this.W, w = this.tel ? 110 : 160;
    const clave = [acercado, this.tel, hoyFuera, hay, periodo.nivel].join();
    if (caja.dataset.clave === clave) { // lo mismo en otro sitio: basta el nombre y el marco
      if (!acercado) return;
      caja.querySelector(".donde")!.textContent = nombrar(...ver);
      const { x, ancho } = marcoDeMiniatura(h, w, ver), marco = caja.querySelector(".marco")!;
      marco.setAttribute("x", String(x));
      marco.setAttribute("width", String(ancho));
      return;
    }
    const conFoco = caja.contains(document.activeElement), paso = (document.activeElement as HTMLElement | null)?.dataset.paso;
    const que = { ano: "Año", mes: "Mes", dia: "Día" }[periodo.nivel];
    const flecha = (paso: number, nombre: string, signo: string, tecla: string) =>
      `<button data-paso="${paso}" aria-label="${nombre}" title="${nombre} (Ctrl + ${tecla})" aria-keyshortcuts="Control+Arrow${paso < 0 ? "Left" : "Right"}" aria-disabled="${!hay[paso < 0 ? 0 : 1]}">${signo}</button>`;
    caja.innerHTML = acercado ? `<div class="paso-cap" role="group" aria-label="Periodos">
        ${flecha(-1, que + " anterior con lecturas", "‹", "←")}
        <button class="mini" title="Volver a toda la historia"><small>Toda la historia</small>${miniaturaHistoria(h, w, ver)}</button>
        ${flecha(1, que + " siguiente con lecturas", "›", "→")}
      </div><div class="donde" role="status">${nombrar(...ver)}</div>
      ${hoyFuera ? '<div class="acciones-cap"><button data-hoy>Hoy</button></div>' : ""}` : "";
    caja.dataset.clave = clave;
    if (conFoco) (caja.querySelector<HTMLElement>(paso ? `[data-paso="${paso}"]` : ".nada") ?? this.el!).focus({ preventScroll: true });
  }

  // ——— Moverse ———

  private periodoActual(): Periodo {
    const [a, b] = this.aLaVista(), { escala } = this.h!, dias = escala.sitio(b) - escala.sitio(a);
    return periodoDe(dias < 60 && b - a < 62 ? "mes" : "ano", (a + b) / 2);
  }

  /** Va a otro sitio y recuerda este, para que «atrás» vuelva aquí mismo. */
  private ir(hasta: Sitio, recordar = true) {
    if (!this.plano) return;
    this.quitarAviso();
    if (recordar) {
      this.recordar();
      this.pila.push(this.sitio);
    }
    if (hasta === TODO) this.pila = [];
    const { escala } = this.h!, px1 = this.px, px2 = this.pxDe(hasta);
    const c1 = escala.sitio(this.momentoEn(this.W / 2));
    const c2 = hasta.dias ? escala.sitio(hasta.centro) : (this.W / 2 - this.plano.x0) / px2;
    const dura = this.quieto.matches ? 0 : 300, inicio = performance.now();
    cancelAnimationFrame(this.animacion);
    const paso = (ahora: number) => {
      if (!this.el?.isConnected || !this.plano) return;
      const t = dura ? Math.min(1, Math.max(0, ahora - inicio) / dura) : 1, s = 1 - (1 - t) ** 3;
      this.px = px1 * (px2 / px1) ** s;
      this.enGesto = true;
      this.reacomodar();
      // El centro viaja al ritmo del acercamiento: así el punto de llegada no se sale por un lado.
      const parte = Math.abs(px2 / px1 - 1) < 0.01 ? s : (1 / this.px - 1 / px1) / (1 / px2 - 1 / px1);
      this.mover(this.plano.x0 + (c1 + (c2 - c1) * parte) * this.px - this.W / 2);
      if (t < 1) this.animacion = requestAnimationFrame(paso);
    };
    paso(inicio);
  }

  private irAPeriodo({ desde, hasta }: Periodo) {
    this.ir(this.sitioDe(desde, hasta));
  }

  private pasar(paso: -1 | 1) {
    const otro = this.plano && vecino(this.h!, this.periodoActual(), paso);
    if (!otro) return;
    // Pasar de mes en mes no se apila: «atrás» devuelve a donde se estaba antes de empezar a pasarlos.
    this.ir(this.sitioDe(otro.desde, otro.hasta), !this.plano!.acercado);
    this.lienzo.querySelector<HTMLElement>(`[data-paso="${paso}"]`)?.focus({ preventScroll: true });
  }

  private tecla(ev: KeyboardEvent) {
    // Que no lleguen al libro ni a la biblioteca que hay debajo.
    ev.stopPropagation();
    const flecha = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : undefined;
    if (ev.key === "Escape") {
      ev.preventDefault();
      this.retroceder();
    } else if ((ev.key === "Enter" || ev.key === " ") && (ev.target as Element).matches('[role="button"]')) {
      ev.preventDefault();
      (ev.target as HTMLElement).click();
    } else if (!this.plano || this.abriendo) return;
    else if (flecha) {
      // También con el foco en una portada: las flechas recorren la espina.
      ev.preventDefault();
      if (ev.ctrlKey) this.pasar(flecha); else this.mover(this.izq + flecha * this.W * 0.12);
    } else if (["+", "=", "-"].includes(ev.key)) {
      ev.preventDefault();
      this.acercar(this.px * (ev.key === "-" ? 1 / PASO_TECLA : PASO_TECLA), this.W / 2);
    } else if (ev.key === "0") {
      ev.preventDefault();
      this.ir(TODO);
    } else if (ev.key === "Home" || ev.key === "End") {
      ev.preventDefault();
      this.mover(ev.key === "Home" ? 0 : this.plano.ancho);
    }
  }

  private tocar(el: Element) {
    if (el.closest(".volver-cajon")) {
      if (this.abriendo) this.acciones.cancelar();
      this.terminarAviso();
      return this.salir();
    }
    if (el.closest(".girar")) {
      this.girar.hidden = true;
      return;
    }
    if (this.abriendo) return;
    this.quitarAviso();
    if (el.closest(".mini")) return this.ir(TODO);
    if (el.closest("[data-hoy]")) return this.irAPeriodo(periodoDe("mes", this.h!.hoy - 1));
    const dato = (nombre: "paso" | "mazo" | "periodo") => el.closest<HTMLElement>(`[data-${nombre}]`)?.dataset[nombre];
    const paso = dato("paso");
    if (paso) return this.pasar(paso === "1" ? 1 : -1);
    const mazo = dato("mazo");
    if (mazo) {
      const [desde, hasta] = mazo.split(":").map(Number);
      return this.ir(this.sitioDe(desde, hasta, 0.6));
    }
    const libroId = el.closest<HTMLElement>(".cubierta")?.dataset.libro;
    if (libroId) return this.abrirLibro(libroId);
    if (el.closest("[data-cabeza]")) return this.irAPeriodo(periodoDe("mes", this.h!.desde));
    const periodo = dato("periodo");
    if (periodo) {
      const [nivel, desde] = periodo.split(":");
      this.irAPeriodo(periodoDe(nivel as Nivel, Number(desde)));
    }
  }

  private abrirLibro(libroId: string) {
    const libro = this.h!.temporadas.find(t => t.libro.libroId === libroId)!.libro;
    this.destacar();
    if (libro.quitado) {
      return this.avisar(libro.titulo ? `«${libro.titulo}» ya no está en este dispositivo. Vuelve a añadirlo para ver su espina: sus notas siguen guardadas.`
        : "Ese libro ya no está en este dispositivo. Lo que escribiste en él sigue guardado.");
    }
    cancelAnimationFrame(this.animacion);
    this.abriendo = libroId;
    this.avisar(`Abriendo la espina de «${libro.titulo}»…`);
    this.lienzo.classList.add("ocupado");
    this.acciones.abrirEspina(libroId);
  }

  private enfocar(libroId: string) {
    (this.lienzo.querySelector<HTMLElement>(`.cubierta[data-libro="${CSS.escape(libroId)}"]`) ?? this.el)?.focus({ preventScroll: true });
  }

  private avisar(texto: string) {
    this.quitarAviso();
    const aviso = document.createElement("p");
    aviso.className = "aviso-historia";
    aviso.setAttribute("role", "status");
    aviso.textContent = texto;
    this.lienzo.append(aviso);
  }

  private quitarAviso() {
    const aviso = this.lienzo.querySelector(".aviso-historia");
    aviso?.remove();
    return !!aviso;
  }

  private terminarAviso() {
    this.abriendo = undefined;
    this.lienzo.classList.remove("ocupado");
    this.quitarAviso();
  }
}

/**
 * Las portadas que se han visto. La imagen de un libro no se lee del dispositivo hasta que su portada
 * entra en la pantalla, y las que hace rato que no se ven se sueltan.
 */
class Portadas {
  private urls = new Map<string, { portada: Blob; url: string }>();

  url({ libroId, portada }: LibroLeido) {
    if (!portada?.size) return;
    const guardada = this.urls.get(libroId);
    // Volver a ponerla la deja al final: la primera es siempre la que lleva más tiempo sin usarse.
    this.urls.delete(libroId);
    if (guardada && guardada.portada.size !== portada.size) URL.revokeObjectURL(guardada.url);
    const vigente = guardada?.portada.size === portada.size ? guardada : { portada, url: URL.createObjectURL(portada) };
    this.urls.set(libroId, vigente);
    if (this.urls.size > URLS_GUARDADAS) {
      const [vieja, { url }] = this.urls.entries().next().value!;
      URL.revokeObjectURL(url); // lo que ya está dibujado no se borra: solo no se podrá volver a cargar de ahí
      this.urls.delete(vieja);
    }
    return vigente.url;
  }

  vaciar() {
    for (const { url } of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }
}

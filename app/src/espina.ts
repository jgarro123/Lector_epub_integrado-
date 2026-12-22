import { acomodarFichas, PERFIL } from "./core/espina";
import { finDeTramo, type Mapa } from "./core/mapa";
import type { Nota } from "./core/notas";
import type { Lector } from "./lector";
import { contenidoFicha, dibujarPez, esc, miniatura, prepararPez, trazosCapitulo,
  type LibroPez, type MarcaPez } from "./pez";

type Capitulo = LibroPez["capitulos"][number];
type Paginacion = { total: number; paginas: Map<string, number> };

const AVISO_GIRAR_MS = 4000;

export class Espina {
  private dialogo = document.querySelector<HTMLDialogElement>("#espina")!;
  private pantalla = this.dialogo.querySelector<HTMLElement>(".pantalla")!;
  private lienzo = this.dialogo.querySelector<HTMLElement>(".lienzo")!;
  private girar = this.dialogo.querySelector<HTMLElement>(".girar")!;
  private esperaGirar?: ReturnType<typeof setTimeout>;
  private libro?: LibroPez;
  private capitulo?: Capitulo;
  private relato = false;
  private tel = false;
  private cancelar?: AbortController;
  private cerrarFicha?: () => void;
  private medidas?: Promise<[number, Paginacion]>;

  constructor(private lector: Lector, private elegir: (id: string) => void, private cuaderno: () => void,
    private irACapitulo: (fraccion: number) => void) {
    // El diálogo deja el cajón intacto debajo. Sus teclas no deben pasar
    // páginas ni los gestos activar el libro de fondo.
    this.dialogo.onkeydown = ev => {
      ev.stopPropagation();
      const destino = ev.target as HTMLElement;
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.retroceder();
      } else if ((ev.key === "Enter" || ev.key === " ") && destino.matches('[role="button"]')) {
        ev.preventDefault();
        destino.click();
      }
    };
    this.dialogo.oncancel = ev => {
      ev.preventDefault();
      this.cerrar();
    };
    this.dialogo.onclick = ev => this.tocar(ev.target as Element);
    let espera = 0;
    window.addEventListener("resize", () => {
      if (!this.dialogo.open) return;
      clearTimeout(espera);
      espera = window.setTimeout(() => {
        if (!this.dialogo.open) return;
        this.reiniciarMedidas();
        this.dibujar();
      }, 80);
    });
  }

  abrir(titulo: string, mapa: Mapa, notas: ReadonlyMap<string, Nota>) {
    this.dialogo.querySelector(".titulo")!.textContent = titulo;
    this.dialogo.showModal();
    // El consejo de girar el teléfono se da una vez por visita y deja libre el dibujo.
    this.girar.hidden = false;
    clearTimeout(this.esperaGirar);
    this.esperaGirar = setTimeout(() => { this.girar.hidden = true; }, AVISO_GIRAR_MS);
    // Adelantar la lectura de secciones mientras se explora el libro entero.
    void this.lector.caracteresDelLibro();
    this.actualizar(mapa, notas);
  }

  actualizar(mapa: Mapa, notas: ReadonlyMap<string, Nota>) {
    if (!this.dialogo.open) return;
    this.libro = prepararPez(mapa, notas, this.lector.fraccionActual);
    if (this.capitulo) this.capitulo = this.libro.capitulos[this.capitulo.i];
    this.reiniciarMedidas();
    this.dibujar();
  }

  /** Un paso atrás. Lo comparten Esc y el botón Atrás de Android. */
  retroceder(): boolean {
    if (!this.dialogo.open) return false;
    if (this.cerrarFicha) this.cerrarFicha();
    else if (this.capitulo) this.todo();
    else this.cerrar();
    return true;
  }

  private reiniciarMedidas() {
    this.cancelar?.abort();
    this.medidas = undefined;
    this.cerrarFicha = undefined;
  }

  cerrar() {
    if (!this.dialogo.open) return;
    clearTimeout(this.esperaGirar);
    this.reiniciarMedidas();
    this.libro = this.capitulo = undefined;
    this.lienzo.replaceChildren();
    this.dialogo.close();
  }

  private todo() {
    const indice = this.capitulo?.i;
    this.capitulo = undefined;
    this.reiniciarMedidas();
    this.dibujar();
    this.lienzo.querySelector<HTMLElement>(`.vertebra-zona[data-abrir="${indice}"]`)?.focus();
  }

  private tocar(el: Element) {
    if (el.closest(".volver-cajon")) return this.cerrar();
    if (el.closest(".girar")) {
      this.girar.hidden = true;
      return;
    }
    if (el.closest(".mini")) return this.todo();
    if (el.closest("[data-ir-capitulo]")) {
      if (this.capitulo) this.irACapitulo(this.capitulo.desde);
      return;
    }
    if (el.closest("[data-cuaderno]")) return this.cuaderno();
    const abrir = el.closest<HTMLElement>("[data-abrir]")?.dataset.abrir;
    if (abrir !== undefined) {
      this.capitulo = this.libro?.capitulos[Number(abrir)];
      this.relato = false;
      this.dibujar();
      this.lienzo.querySelector<HTMLElement>(".mini")?.focus();
      return;
    }
    const modo = el.closest<HTMLElement>("[data-modo-cap]")?.dataset.modoCap;
    if (modo) {
      this.relato = modo === "leer";
      this.dibujar();
      this.lienzo.querySelector<HTMLButtonElement>(".modo-cap .activo")?.focus();
      return;
    }
    const salto = el.closest<HTMLElement>("[data-saltar]")?.dataset.saltar;
    if (salto) return this.elegir(salto);
    if (el.closest(".desplegada") && !el.closest(".cerrar")) return;
    if (this.cerrarFicha) return this.cerrarFicha();
    const ficha = el.closest<HTMLElement>("[data-ficha]");
    const marca = ficha && this.libro?.marcas.find(m => m.id === ficha.dataset.ficha);
    if (ficha && marca) this.desplegar(ficha, marca);
  }

  private dibujar() {
    const libro = this.libro;
    if (!libro) return;
    this.cerrarFicha = undefined;
    const { clientWidth: w, clientHeight: h } = this.dialogo;
    const W = Math.max(w, h), alto = Math.min(w, h);
    this.tel = W < 900;
    this.dialogo.classList.toggle("vertical", h > w);
    this.dialogo.style.setProperty("--ancho", w + "px");
    this.pantalla.classList.toggle("tel", this.tel);
    this.pantalla.style.width = W + "px";
    this.pantalla.style.height = alto + "px";
    const H = this.lienzo.clientHeight;
    if (!this.capitulo) {
      this.lienzo.innerHTML = dibujarPez(libro, W, H, this.tel);
      return;
    }
    const c = this.capitulo;
    // Un rango que cruza capítulos sigue siendo una sola ficha en el libro.
    // Dentro de cada capítulo se muestra la parte del tramo que lo atraviesa.
    const marcas = libro.marcas.filter(m => m.cap === c.i ||
      (m.tipo === "subrayado" && m.cap < c.i && m.original.ancla?.continuaciones?.length &&
        (m.original.ancla.fraccionFin ?? 0) > c.desde));
    this.lienzo.innerHTML = `<button class="mini" title="Volver a todo el libro"><small>Todo el libro</small>${miniatura(libro, c.i, this.tel ? 110 : 160)}</button>
      <div class="acciones-cap">
        <button data-ir-capitulo>Ir al capítulo</button>
        <div class="modo-cap" role="group" aria-label="Vista del capítulo">
          <button data-modo-cap="espina" aria-pressed="${!this.relato}" class="${this.relato ? "" : "activo"}">Espina</button>
          <button data-modo-cap="leer" aria-pressed="${this.relato}" class="${this.relato ? "activo" : ""}">Leer</button>
        </div>
      </div>
      <div class="preparando" role="status">Abriendo capítulo…</div>`;
    const espera = this.lienzo.querySelector(".preparando")!;
    if (!this.medidas) {
      this.cancelar = new AbortController();
      this.medidas = Promise.all([
        this.lector.caracteresDelLibro(),
        this.lector.paginasDeCapitulo(c.desde, c.hasta, marcas.map(m => m.original), this.cancelar.signal),
      ]);
    }
    // Si se giró la pantalla, llegó una nota o se salió del capítulo,
    // la medición anterior no puede sustituir la vista nueva.
    void Promise.all([this.medidas, document.fonts.ready]).then(([[longitud, paginas]]) => {
      if (!espera.isConnected) return;
      espera.remove();
      if (this.relato) this.leer(c, marcas, paginas);
      else this.acomodar(c, marcas, paginas, longitud, W, H);
    });
  }

  private leer(c: Capitulo, marcas: MarcaPez[], { total, paginas }: Paginacion) {
    const nombre = esc(c.etiqueta || c.romano);
    const titulo = /^cap[ií]tulo\s/i.test(nombre) ? nombre : `<small>Capítulo ${c.romano}</small>${nombre}`;
    const nota = marcas.filter(m => m.tipo === "capitulo").map(m =>
      `<p class="del-cap" role="button" tabindex="0" data-saltar="${esc(m.id)}">${esc(m.nota)}</p>`).join("");
    const entradas = marcas.filter(m => m.tipo !== "capitulo").map(m => {
      const relativa = (m.x - c.desde) / (c.hasta - c.desde);
      const pagina = paginas.get(m.id) ?? (total ? Math.max(1, Math.round(relativa * total)) : "");
      return `<button class="entrada ${m.tipo}" data-saltar="${esc(m.id)}" style="--c:${m.color};--t:${m.trazo}">
        <span class="pag">${pagina}</span><span class="cuerpo">${contenidoFicha(m, this.tel, true)}</span>
      </button>`;
    }).join("");
    this.lienzo.insertAdjacentHTML("afterbegin", `<div class="leer" tabindex="0"><div class="col">
      <h2>${titulo}</h2>${nota}${entradas}</div></div>`);
  }

  private acomodar(c: Capitulo, marcas: MarcaPez[], paginacion: Paginacion, longitud: number, W: number, H: number) {
    const tel = this.tel;
    const { ancho, inicio } = tel ? PERFIL.telefono : PERFIL.grande;
    const vista = document.createElement("div");
    vista.className = "abierto";
    vista.tabIndex = 0;
    const lamina = document.createElement("div");
    lamina.className = "lamina";
    // Escribimos todas las fichas antes de consultar el primer alto. Así Edge
    // calcula una sola disposición, incluso con cientos de subrayados.
    const porId = new Map(marcas.map(m => [m.id, m]));
    const fichas = marcas.map(m => {
      const el = document.createElement("div");
      el.className = "ficha-cita " + m.tipo;
      el.dataset.ficha = m.id;
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      el.style.width = (m.tipo === "capitulo" ? inicio - 30 : ancho) + "px";
      el.style.setProperty("--c", m.color);
      el.style.setProperty("--t", m.trazo);
      el.innerHTML = contenidoFicha(m, tel);
      lamina.append(el);
      return { el, m };
    });
    vista.append(lamina);
    this.lienzo.prepend(vista);
    const elementos = new Map(fichas.map(({ el, m }) => [m.id, el]));
    const notas = fichas.filter(f => f.m.tipo === "capitulo").map(({ el }) => ({ el, alto: el.offsetHeight + 8 }));
    const relativo = (f: number) => Math.min(1, Math.max(0, (f - c.desde) / (c.hasta - c.desde)));
    const medidas = fichas.filter(f => f.m.tipo !== "capitulo").map(({ el, m }) => ({
      id: m.id, alto: el.offsetHeight, inicio: relativo(m.x),
      fin: m.tipo === "subrayado" ? relativo(finDeTramo(m.original.ancla!, longitud)) : undefined,
    }));
    const plano = acomodarFichas(medidas, W, H, tel, notas.reduce((s, f) => s + f.alto, 0));
    lamina.style.width = plano.ancho + "px";
    lamina.style.height = plano.alto + "px";
    for (const f of plano.fichas) {
      const el = elementos.get(f.id)!;
      el.style.left = f.x + "px";
      el.style.top = f.top + "px";
    }
    let y = plano.eje + (tel ? 14 : 22);
    for (const f of notas) {
      f.el.style.left = "12px";
      f.el.style.top = y + "px";
      y += f.alto;
    }
    lamina.insertAdjacentHTML("afterbegin", trazosCapitulo(plano, porId, Math.max(1, paginacion.total), tel) +
      `<div class="titulo-cap" style="left:14px;top:${plano.eje - (tel ? 60 : 80)}px"><small>Capítulo</small>${c.romano}</div>`);
    vista.scrollLeft = Math.max(0, (plano.fichas[0]?.x ?? 0) - (tel ? 150 : 230));
    vista.scrollTop = Math.max(0, plano.eje - H / 2);
    arrastrar(vista, this.dialogo.classList.contains("vertical"));
  }

  private desplegar(el: HTMLElement, marca: MarcaPez) {
    const lamina = el.parentElement!;
    const vista = lamina.parentElement!;
    const antes = el.style.cssText;
    const contenido = el.innerHTML;
    const ancho = Math.min(this.tel ? 360 : 460, vista.clientWidth - 40);
    const x = el.offsetLeft - (ancho - el.offsetWidth) / 2;
    el.classList.add("desplegada");
    lamina.classList.add("con-desplegada");
    el.style.width = ancho + "px";
    el.style.left = Math.max(10, Math.min(lamina.clientWidth - ancho - 10, x)) + "px";
    el.style.maxHeight = Math.max(112, vista.clientHeight - 86) + "px";
    el.removeAttribute("role");
    el.innerHTML = contenidoFicha(marca, this.tel, true) +
      `<div class="acciones"><button class="cerrar">Cerrar</button><button class="ir" data-saltar="${esc(marca.id)}">Ir al pasaje</button></div>`;
    // offset* se mide en el sistema de coordenadas del lienzo incluso si
    // el teléfono está girado. Dejamos a la vista las acciones y la miniatura.
    const top = Math.max(66, Math.min(el.offsetTop, lamina.clientHeight - el.offsetHeight - 12));
    el.style.top = top + "px";
    vista.scrollLeft = Math.min(el.offsetLeft - 12, Math.max(vista.scrollLeft, el.offsetLeft + ancho + 12 - vista.clientWidth));
    vista.scrollTop = Math.min(top - 66, Math.max(vista.scrollTop, top + el.offsetHeight + 12 - vista.clientHeight));
    el.querySelector("button")!.focus({ preventScroll: true });
    this.cerrarFicha = () => {
      this.cerrarFicha = undefined;
      el.classList.remove("desplegada");
      lamina.classList.remove("con-desplegada");
      el.style.cssText = antes;
      el.setAttribute("role", "button");
      el.innerHTML = contenido;
      el.focus({ preventScroll: true });
    };
  }
}

// El gesto táctil y la rueda usan el desplazamiento nativo. Para el ratón
// capturamos el puntero solo después de distinguir el arrastre de un clic.
function arrastrar(vista: HTMLElement, girada: boolean) {
  let inicio: { x: number; y: number; l: number; t: number } | undefined;
  let movido = false;
  vista.onpointerdown = ev => {
    movido = false;
    if (ev.pointerType === "touch" || ev.button !== 0 || (ev.target as Element).closest(".desplegada")) return;
    inicio = { x: ev.clientX, y: ev.clientY, l: vista.scrollLeft, t: vista.scrollTop };
  };
  vista.onpointermove = ev => {
    if (!inicio || !(ev.buttons & 1)) return;
    const dx = ev.clientX - inicio.x, dy = ev.clientY - inicio.y;
    if (!movido && Math.hypot(dx, dy) < 4) return;
    vista.setPointerCapture(ev.pointerId);
    movido = true;
    vista.classList.add("arrastrando");
    vista.scrollLeft = inicio.l - (girada ? dy : dx);
    vista.scrollTop = inicio.t - (girada ? -dx : dy);
  };
  vista.onpointerup = vista.onpointercancel = () => {
    inicio = undefined;
    vista.classList.remove("arrastrando");
  };
  vista.onclick = ev => { if (movido) ev.stopPropagation(); };
}

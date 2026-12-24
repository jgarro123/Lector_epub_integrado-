import { acomodarFichas, PERFIL } from "./core/espina";
import { finDeTramo, type Mapa } from "./core/mapa";
import type { Destino } from "./core/cuadernos";
import type { Nota } from "./core/notas";
import type { Lector } from "./lector";
import { LetraAMano, type FuenteEscrita } from "./letra-a-mano";
import { lienzoLibre } from "./lienzo-libre";
import { contenidoFicha, dibujarPez, esc, medidasPez, miniatura, prepararPez, trazosCapitulo,
  type LibroPez, type MarcaPez } from "./pez";

type Capitulo = LibroPez["capitulos"][number];
type Paginacion = { total: number; paginas: Map<string, number> };

// Lo que hay en pantalla, sea el libro entero o un capítulo. Se acerca alrededor de un punto,
// que se queda quieto bajo los dedos, y recuerda su sitio para cuando se vuelva a dibujar.
interface Vista {
  el: HTMLElement;
  zoom(): number;
  acercar(zoom: number, x: number, y: number): void;
  recordar(): void;
}

const AVISO_GIRAR_MS = 4000;
const ZOOM_LIBRO = 12; // hasta dónde se estira la espina del libro entero
const ZOOM_CAPITULO = 2.5;
const PASO_TECLA = 1.3;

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
  private vista?: Vista;
  private animacion = 0;
  // Dónde estaba mirando: en el libro, qué fracción de la espina; en el capítulo, además, cuánto
  // se aparta de ella. No son píxeles, así que valen aunque gire la pantalla o llegue una nota.
  private sitioLibro = { zoom: 1, x: 0 };
  private sitioCapitulo?: { i: number; zoom: number; x: number; y: number };
  private letra: LetraAMano;
  private notas: ReadonlyMap<string, Nota> = new Map();
  private nota = (id: string) => this.notas.get(id);

  constructor(private lector: Lector, private elegir: (id: string, destino?: Destino) => void, private cuaderno: () => void,
    private irACapitulo: (fraccion: number) => void, escritas: FuenteEscrita) {
    this.letra = new LetraAMano(escritas);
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
      } else if (this.capitulo && ["ArrowLeft", "ArrowRight"].includes(ev.key) &&
          (ev.shiftKey || this.relato || destino.closest("[data-paso]"))) {
        // En «Espina» las flechas solas mueven el dibujo, salvo desde los propios botones.
        ev.preventDefault();
        this.pasar(ev.key === "ArrowLeft" ? -1 : 1);
      } else if (this.vista && ["+", "=", "-", "0"].includes(ev.key)) {
        ev.preventDefault();
        const { el, zoom } = this.vista;
        this.irAZoom(ev.key === "0" ? 1 : zoom() * (ev.key === "-" ? 1 / PASO_TECLA : PASO_TECLA),
          el.clientWidth / 2, el.clientHeight / 2);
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
    this.notas = notas;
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
    this.libro = this.capitulo = this.vista = this.sitioCapitulo = undefined;
    this.sitioLibro = { zoom: 1, x: 0 };
    this.lienzo.replaceChildren();
    this.letra.vaciar();
    this.dialogo.close();
  }

  /** Acerca en unos pocos pasos, para no perder de vista dónde se estaba. */
  private irAZoom(hasta: number, x: number, y: number) {
    const vista = this.vista;
    if (!vista) return;
    cancelAnimationFrame(this.animacion);
    const desde = vista.zoom();
    const dura = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180;
    const inicio = performance.now();
    const paso = (ahora: number) => {
      if (this.vista !== vista) return;
      const t = dura ? Math.min(1, Math.max(0, ahora - inicio) / dura) : 1;
      vista.acercar(desde * (hasta / desde) ** (1 - (1 - t) ** 2), x, y);
      if (t < 1) this.animacion = requestAnimationFrame(paso);
    };
    paso(inicio);
  }

  private hacerLibre(vista: Vista) {
    this.vista = vista;
    lienzoLibre(vista.el, () => this.dialogo.classList.contains("vertical"), (factor, en) => {
      cancelAnimationFrame(this.animacion);
      vista.acercar(vista.zoom() * factor, en.x, en.y);
    });
  }

  private todo() {
    const indice = this.capitulo?.i;
    this.capitulo = undefined;
    this.reiniciarMedidas();
    this.dibujar();
    this.lienzo.querySelector<HTMLElement>(`.vertebra-zona[data-abrir="${indice}"]`)?.focus();
  }

  /** Al capítulo de al lado, tenga notas o no. «Atrás» sigue llevando a todo el libro. */
  private pasar(paso: number) {
    const otro = this.capitulo && this.libro?.capitulos[this.capitulo.i + paso];
    if (!otro) return;
    this.capitulo = otro;
    // Con varios toques seguidos, lo de los capítulos ya pasados no debe retrasar ni tapar al último.
    this.reiniciarMedidas();
    this.letra.olvidarPendientes();
    this.dibujar();
    this.sitioCapitulo = undefined; // se empieza por el principio
    // En la misma flecha, también en los extremos: Intro repetido avanza sin buscarla.
    this.lienzo.querySelector<HTMLElement>(`[data-paso="${paso}"]`)?.focus();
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
    const paso = el.closest<HTMLElement>("[data-paso]")?.dataset.paso;
    if (paso) return this.pasar(Number(paso));
    const modo = el.closest<HTMLElement>("[data-modo-cap]")?.dataset.modoCap;
    if (modo) {
      this.relato = modo === "leer";
      this.dibujar();
      this.lienzo.querySelector<HTMLButtonElement>(".modo-cap .activo")?.focus();
      return;
    }
    const salto = el.closest<HTMLElement>("[data-saltar]")?.dataset;
    // Un símbolo dice en qué sitio está escrita: la nota se abre enseñando ese.
    if (salto) return this.elegir(salto.saltar!, salto.mano as Destino | undefined);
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
    this.vista?.recordar();
    this.vista = undefined;
    const { clientWidth: w, clientHeight: h } = this.dialogo;
    const W = Math.max(w, h), alto = Math.min(w, h);
    this.tel = W < 900;
    this.dialogo.classList.toggle("vertical", h > w);
    this.dialogo.style.setProperty("--ancho", w + "px");
    this.pantalla.classList.toggle("tel", this.tel);
    this.pantalla.style.width = W + "px";
    this.pantalla.style.height = alto + "px";
    // Al abrirse, el navegador enfoca un botón cuando la pantalla aún mide lo de la última vez. Si se
    // giró el teléfono entretanto, desplaza el diálogo para alcanzarlo y el dibujo quedaría fuera.
    this.dialogo.scrollTo(0, 0);
    const H = this.lienzo.clientHeight;
    if (!this.capitulo) {
      this.dibujarLibro(libro, W, H);
      return;
    }
    const c = this.capitulo;
    // Un rango que cruza capítulos sigue siendo una sola ficha en el libro.
    // Dentro de cada capítulo se muestra la parte del tramo que lo atraviesa.
    const marcas = libro.marcas.filter(m => m.cap === c.i ||
      (m.tipo === "subrayado" && m.cap < c.i && m.original.ancla?.continuaciones?.length &&
        (m.original.ancla.fraccionFin ?? 0) > c.desde));
    const flecha = (paso: number, nombre: string, signo: string, tecla: string) =>
      `<button data-paso="${paso}" aria-label="${nombre}" title="${nombre} (Mayús + ${tecla})" aria-keyshortcuts="Shift+Arrow${paso < 0 ? "Left" : "Right"}" aria-disabled="${!libro.capitulos[c.i + paso]}">${signo}</button>`;
    this.lienzo.innerHTML = `<div class="paso-cap" role="group" aria-label="Capítulos">
        ${flecha(-1, "Capítulo anterior", "‹", "←")}
        <button class="mini" title="Volver a todo el libro"><small>Todo el libro</small>${miniatura(libro, c.i, this.tel ? 110 : 160)}</button>
        ${flecha(1, "Capítulo siguiente", "›", "→")}
      </div>
      <div class="acciones-cap">
        <button data-ir-capitulo>Ir al capítulo</button>
        <div class="modo-cap" role="group" aria-label="Vista del capítulo">
          <button data-modo-cap="espina" aria-pressed="${!this.relato}" class="${this.relato ? "" : "activo"}">Espina</button>
          <button data-modo-cap="leer" aria-pressed="${this.relato}" class="${this.relato ? "activo" : ""}">Leer</button>
        </div>
      </div>
      <div class="preparando" role="status">Abriendo el capítulo ${c.romano}…</div>`;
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
    const aMano = this.letra.preparar(marcas.flatMap(m => m.manuscritas.flatMap(({ notaId }) => this.nota(notaId) ?? [])), this.relato ? "leer" : "ficha");
    void Promise.all([this.medidas, document.fonts.ready, aMano]).then(([[longitud, paginas]]) => {
      if (!espera.isConnected) return;
      espera.remove();
      if (this.relato) this.leer(c, marcas, paginas);
      else this.acomodar(c, marcas, paginas, longitud, W, H);
    });
  }

  private dibujarLibro(libro: LibroPez, W: number, H: number) {
    const tel = this.tel;
    const el = document.createElement("div");
    el.className = "abierto todo";
    el.tabIndex = -1;
    this.lienzo.replaceChildren(el);
    let zoom = this.sitioLibro.zoom;
    const pintar = () => {
      // Se cambia el dibujo entero. Si el foco estaba dentro, se queda en el lienzo y las teclas siguen valiendo.
      const conFoco = el.contains(document.activeElement);
      el.innerHTML = dibujarPez(libro, W, H, tel, zoom);
      if (conFoco) el.focus({ preventScroll: true });
    };
    const enEspina = (x: number) => {
      const { x0, util } = medidasPez(W, tel, zoom);
      return (el.scrollLeft + x - x0) / util;
    };
    const poner = (fraccion: number, x: number) => {
      const { x0, util } = medidasPez(W, tel, zoom);
      el.scrollLeft = x0 + fraccion * util - x;
    };
    pintar();
    if (zoom > 1) poner(this.sitioLibro.x, W / 2);
    this.hacerLibre({
      el,
      zoom: () => zoom,
      acercar: (nuevo, x) => {
        nuevo = Math.max(1, Math.min(ZOOM_LIBRO, nuevo));
        if (nuevo === zoom) return;
        const fraccion = enEspina(x);
        zoom = nuevo;
        pintar();
        poner(fraccion, x);
      },
      recordar: () => { this.sitioLibro = { zoom, x: enEspina(W / 2) }; },
    });
  }

  private leer(c: Capitulo, marcas: MarcaPez[], { total, paginas }: Paginacion) {
    const nombre = esc(c.etiqueta || c.romano);
    const titulo = /^cap[ií]tulo\s/i.test(nombre) ? nombre : `<small>Capítulo ${c.romano}</small>${nombre}`;
    const nota = marcas.filter(m => m.tipo === "capitulo").map(m =>
      `<p class="del-cap" role="button" tabindex="0" data-saltar="${esc(m.id)}">${contenidoFicha(m, this.tel, "leer")}</p>`).join("");
    const entradas = marcas.filter(m => m.tipo !== "capitulo").map(m => {
      const relativa = (m.x - c.desde) / (c.hasta - c.desde);
      const pagina = paginas.get(m.id) ?? (total ? Math.max(1, Math.round(relativa * total)) : "");
      return `<button class="entrada ${m.tipo}" data-saltar="${esc(m.id)}" style="--c:${m.color};--t:${m.trazo}">
        <span class="pag">${pagina}</span><span class="cuerpo">${contenidoFicha(m, this.tel, "leer")}</span>
      </button>`;
    }).join("");
    this.lienzo.insertAdjacentHTML("afterbegin", `<div class="leer" tabindex="0"><div class="col">
      <h2>${titulo}</h2>${nota}${entradas}</div></div>`);
    void this.letra.colocar(this.lienzo, this.nota);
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
    // La mesa mide lo que ocupa la lámina ya ampliada. Así el desplazamiento llega justo a los bordes.
    const mesa = document.createElement("div");
    mesa.className = "mesa";
    mesa.append(lamina);
    vista.append(mesa);
    this.lienzo.prepend(vista);
    // Ya están preparados: entran en el acto y cuentan en el alto que se mide a continuación.
    void this.letra.colocar(lamina, this.nota);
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

    const lejos = Math.min(1, vista.clientWidth / plano.ancho, vista.clientHeight / plano.alto);
    let zoom = 1, margenX = 0, margenY = 0;
    const ampliar = (nuevo: number) => {
      zoom = Math.max(lejos, Math.min(ZOOM_CAPITULO, nuevo));
      const ancho = Math.max(vista.clientWidth, plano.ancho * zoom);
      const alto = Math.max(vista.clientHeight, plano.alto * zoom);
      // Al alejar, lo que cabe entero se queda centrado.
      margenX = (ancho - plano.ancho * zoom) / 2;
      margenY = (alto - plano.alto * zoom) / 2;
      mesa.style.width = ancho + "px";
      mesa.style.height = alto + "px";
      lamina.style.transform = `translate(${margenX}px, ${margenY}px) scale(${zoom})`;
      // Solo en la ficha abierta: puesta en la lámina, el navegador recalcularía todas en cada paso.
      lamina.querySelector<HTMLElement>(".desplegada")?.style.setProperty("--zoom", String(zoom));
    };
    const enLamina = (x: number, y: number) =>
      ({ x: (vista.scrollLeft + x - margenX) / zoom, y: (vista.scrollTop + y - margenY) / zoom });
    const poner = (p: { x: number; y: number }, x: number, y: number) => {
      vista.scrollLeft = margenX + p.x * zoom - x;
      vista.scrollTop = margenY + p.y * zoom - y;
    };
    const cx = vista.clientWidth / 2, cy = vista.clientHeight / 2;
    const sitio = this.sitioCapitulo;
    ampliar(sitio?.i === c.i ? sitio.zoom : 1);
    if (sitio?.i === c.i) poner({ x: plano.inicio + sitio.x * plano.util, y: plano.eje + sitio.y }, cx, cy);
    else poner({ x: (plano.fichas[0]?.x ?? 0) - (tel ? 150 : 230), y: plano.eje }, 0, H / 2);
    const libre: Vista = {
      el: vista,
      zoom: () => zoom,
      acercar: (nuevo, x, y) => {
        const p = enLamina(x, y);
        ampliar(nuevo);
        poner(p, x, y);
      },
      recordar: () => {
        const p = enLamina(vista.clientWidth / 2, vista.clientHeight / 2);
        this.sitioCapitulo = { i: c.i, zoom, x: (p.x - plano.inicio) / plano.util, y: p.y - plano.eje };
      },
    };
    this.hacerLibre(libre);
    // Doble toque en el papel: ver el capítulo entero, o volver al tamaño de lectura en ese punto.
    vista.ondblclick = ev => {
      if ((ev.target as Element).closest("[data-ficha]")) return;
      const r = vista.getBoundingClientRect();
      const girada = this.dialogo.classList.contains("vertical");
      this.irAZoom(zoom > lejos * 1.05 ? lejos : 1,
        girada ? ev.clientY - r.top : ev.clientX - r.left, girada ? r.right - ev.clientX : ev.clientY - r.top);
    };
  }

  private desplegar(el: HTMLElement, marca: MarcaPez) {
    const lamina = el.parentElement!;
    const vista = lamina.closest<HTMLElement>(".abierto")!;
    const mesa = lamina.parentElement!;
    // Con el capítulo alejado, la ficha abierta conserva su tamaño de lectura (ver «--zoom» en el CSS).
    const zoom = this.vista?.zoom() ?? 1;
    const real = Math.max(1, zoom);
    const antes = el.style.cssText;
    const contenido = [...el.childNodes]; // los propios nodos: la letra a mano está dibujada en ellos
    const ancho = Math.min(this.tel ? 360 : 460, (vista.clientWidth - 40) / real);
    // Las cuentas van en el lienzo ya ampliado, que es lo que se ve. offset* se mide sin el giro
    // del teléfono. Al final se pasa a las medidas de la lámina.
    const margenX = (mesa.clientWidth - lamina.clientWidth * zoom) / 2;
    const margenY = (mesa.clientHeight - lamina.clientHeight * zoom) / 2;
    const entre = (min: number, v: number, max: number) => Math.max(min, Math.min(max, v));
    const izquierda = entre(10, margenX + (el.offsetLeft + el.offsetWidth / 2) * zoom - (ancho * real) / 2,
      mesa.clientWidth - ancho * real - 10);
    const arribaFicha = margenY + el.offsetTop * zoom;
    el.classList.add("desplegada");
    lamina.classList.add("con-desplegada");
    el.style.setProperty("--zoom", String(zoom));
    el.style.width = ancho + "px";
    el.style.left = (izquierda - margenX) / zoom + "px";
    el.style.maxHeight = Math.max(112, (vista.clientHeight - 86) / real) + "px";
    el.removeAttribute("role");
    el.innerHTML = contenidoFicha(marca, this.tel, "hoja") +
      `<div class="acciones"><button class="cerrar">Cerrar</button><button class="ir" data-saltar="${esc(marca.id)}">${marca.tipo === "cuaderno" ? "Ver en el cuaderno" : "Ir al pasaje"}</button></div>`;
    // Dejamos a la vista las acciones y la miniatura.
    const situar = () => {
      const alto = el.offsetHeight * real;
      const arriba = entre(66, arribaFicha, mesa.clientHeight - alto - 12);
      el.style.top = (arriba - margenY) / zoom + "px";
      vista.scrollLeft = Math.min(izquierda - 12, Math.max(vista.scrollLeft, izquierda + ancho * real + 12 - vista.clientWidth));
      vista.scrollTop = Math.min(arriba - 66, Math.max(vista.scrollTop, arriba + alto + 12 - vista.clientHeight));
    };
    situar();
    el.querySelector("button")!.focus({ preventScroll: true });
    const cerrar = this.cerrarFicha = () => {
      this.cerrarFicha = undefined;
      el.classList.remove("desplegada");
      lamina.classList.remove("con-desplegada");
      el.style.cssText = antes;
      el.setAttribute("role", "button");
      el.replaceChildren(...contenido);
      el.focus({ preventScroll: true });
    };
    // La hoja completa llega un instante después y la ficha crece: se vuelve a acomodar.
    if (marca.manuscritas.length) void this.letra.colocar(el, this.nota).then(() => { if (this.cerrarFicha === cerrar) situar(); });
  }
}

// De una foto del libro de papel a un pasaje del EPUB (docs/foto-subrayado.md): se toma la foto, se
// señalan las palabras con el dedo, se buscan en el libro abierto y el pasaje queda seleccionado.
// Subrayar lo decide después la barra de siempre: esta pantalla nunca guarda nada.
import type { Camara, Foto } from "./camara";
import { alGuardarCambio } from "./cola-sync";
import { contarPalabras, ordenarPalabras, palabraEn, textoFoto, tramoFoto, type PalabraOrdenada } from "./core/foto";
import { esSeguro, PALABRAS_SEGURAS, soloLetras } from "./core/pasaje";
import type { Lector, PasajeEncontrado } from "./lector";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SVG = "http://www.w3.org/2000/svg";

const UMBRAL = 8; // píxeles antes de distinguir un arrastre de un toque
const PALABRAS_MINIMAS = 3;
const LETRAS_MINIMAS = 8;
const AYUDA = "Pasa el dedo de la primera palabra a la última. Con dos dedos la acercas.";

/** Se anota antes de abrir la cámara: Android puede cerrar la app mientras tanto. */
const CLAVE_PENDIENTE = "mi-lector.foto-pendiente";
export const libroDeLaFoto = () => localStorage.getItem(CLAVE_PENDIENTE);

interface Punto { x: number; y: number }

export class PantallaFoto {
  private dialogo = $<HTMLDialogElement>("pantalla-foto");
  private lienzo = $("lienzo-foto");
  private hoja = $("hoja-foto");
  private imagen = $<HTMLImageElement>("imagen-foto");
  private trazos = $("palabras-foto");
  private estado = $("estado-foto");
  private lista = $("opciones-foto");
  private leido = $("leido-foto");
  private botonBuscar = $<HTMLButtonElement>("btn-buscar-foto");
  private botonRepetir = $<HTMLButtonElement>("btn-repetir-foto");
  private tiradores = [...this.dialogo.querySelectorAll<HTMLElement>(".tirador-foto")];

  private foto?: Foto;
  private palabras: PalabraOrdenada[] = [];
  private extremos?: [number, number]; // las dos palabras señaladas, en cualquier orden
  private vista = { x: 0, y: 0, escala: 1 };
  private turno?: symbol; // lo que se esté esperando: la cámara, la búsqueda o el salto
  private propuesto = false; // hay un pasaje de esta foto a la espera de subrayarse

  constructor(private lector: Lector, private camara: Camara | undefined, private libroAbierto: () => string | null,
    private prepararse: () => Promise<void>) {
    const boton = $<HTMLButtonElement>("btn-foto");
    boton.hidden = !camara;
    boton.onclick = () => void this.abrir();
    this.botonRepetir.onclick = () => void this.abrir();
    this.botonBuscar.onclick = () => void this.buscar();
    $("btn-cerrar-foto").onclick = () => this.cerrar();
    $("btn-volver-foto").onclick = () => this.mostrar();
    this.dialogo.oncancel = ev => { ev.preventDefault(); this.cerrar(); };
    window.addEventListener("resize", () => { if (this.dialogo.open) this.encuadrar(); });
    // Subrayado el pasaje, la foto ya cumplió.
    alGuardarCambio(cambio => { if (cambio.tipo === "notas" && this.propuesto) this.olvidar(); });
    this.escucharDedos();
  }

  get visible() { return this.dialogo.open; }

  /** Pide una foto. Si ya había una y la persona se arrepiente, se queda la anterior. */
  private async abrir() {
    const libro = this.libroAbierto();
    if (!this.camara || !libro) return;
    await this.prepararse();
    localStorage.setItem(CLAVE_PENDIENTE, libro);
    await this.recibir(this.camara.tomar());
  }

  /** Al arrancar: la foto que quedó a medias si Android cerró la app con la cámara abierta. */
  async recuperar() {
    if (this.camara) await this.recibir(this.camara.recuperar());
    else localStorage.removeItem(CLAVE_PENDIENTE);
  }

  private async recibir(pedida: Promise<Foto | undefined>) {
    const turno = this.turno = Symbol();
    this.mostrar();
    this.ocupar("Leyendo la foto…");
    void this.lector.prepararTexto(); // mientras tanto, para que la búsqueda sea inmediata
    let foto: Foto | undefined, fallo: unknown;
    try {
      foto = await pedida;
    } catch (error) {
      fallo = error;
      console.error("No se pudo tomar la foto", error);
    }
    localStorage.removeItem(CLAVE_PENDIENTE);
    if (this.turno !== turno) return; // se cerró mientras se leía: la foto se descarta
    this.turno = undefined;
    if (foto) this.poner(foto);
    else if (!this.foto && !fallo) return this.cerrar();
    this.actualizar();
    if (fallo) {
      this.decir((fallo as { code?: string })?.code === "SIN_CAMARA"
        ? "Este aparato no tiene una app de cámara." : "No se pudo leer la foto. Vuelve a intentarlo.");
    } else if (foto && !this.palabras.length) {
      this.decir("No encontré texto en la foto. Repítela más cerca y con buena luz.");
    }
  }

  private poner(foto: Foto) {
    this.foto = foto;
    this.palabras = ordenarPalabras(foto);
    this.extremos = undefined;
    this.propuesto = false;
    this.lista.replaceChildren();
    this.imagen.src = foto.imagen;
    this.hoja.style.width = foto.ancho + "px";
    this.hoja.style.height = foto.alto + "px";
    this.trazos.setAttribute("viewBox", `0 0 ${foto.ancho} ${foto.alto}`);
    this.trazos.replaceChildren(...this.palabras.map(p => {
      const caja = document.createElementNS(SVG, "rect");
      for (const [nombre, valor] of Object.entries({ x: p.x, y: p.y, width: p.ancho, height: p.alto })) {
        caja.setAttribute(nombre, String(valor));
      }
      return caja;
    }));
    this.encuadrar();
  }

  private mostrar() {
    if (this.dialogo.open) return;
    this.lector.limpiarSeleccion();
    document.body.toggleAttribute("data-foto", false);
    this.dialogo.showModal();
    this.encuadrar();
    this.actualizar();
  }

  /** Suelta la foto y cierra su pantalla. Devuelve false si no estaba abierta. */
  cerrar() {
    if (!this.dialogo.open) return false;
    this.olvidar();
    return true;
  }

  /** Se siguió leyendo: la foto sobra, salvo que se esté mirando o usando. */
  terminar() {
    if (!this.dialogo.open && !this.turno) this.olvidar();
  }

  /** La foto no se guarda en ningún sitio: soltarla de la memoria es borrarla. */
  olvidar() {
    this.turno = undefined;
    this.foto = undefined;
    this.palabras = [];
    this.extremos = undefined;
    this.propuesto = false;
    this.imagen.removeAttribute("src");
    this.trazos.replaceChildren();
    this.lista.replaceChildren();
    document.body.toggleAttribute("data-foto", false);
    this.dialogo.close(); // sin foto, la pantalla no tiene nada que enseñar
  }

  private get tramo() {
    return this.extremos && tramoFoto(this.palabras, ...this.extremos);
  }

  private decir(texto: string) { this.estado.textContent = texto; }

  private ocupar(texto: string) {
    this.decir(texto);
    this.botonBuscar.disabled = this.botonRepetir.disabled = true;
  }

  /** Lo que se ve con las palabras señaladas en este momento. */
  private actualizar() {
    const tramo = this.tramo;
    [...this.trazos.children].forEach((caja, i) =>
      caja.classList.toggle("elegida", !!tramo && i >= tramo[0] && i <= tramo[1]));
    this.leido.textContent = tramo ? resumir(textoFoto(this.palabras, tramo)) : "";
    this.botonRepetir.disabled = !!this.turno;
    this.botonBuscar.disabled = !!this.turno || !tramo;
    if (!this.turno && !this.lista.childElementCount) this.decir(this.palabras.length ? AYUDA : "");
    this.colocarTiradores();
  }

  private senalar(a: number, b: number) {
    if (a < 0 || b < 0 || (this.extremos?.[0] === a && this.extremos[1] === b)) return;
    this.extremos = [a, b];
    this.lista.replaceChildren(); // las opciones eran de otras palabras
    this.actualizar();
  }

  // ---------- Buscar en el libro ----------

  private async buscar() {
    const tramo = this.tramo;
    if (!tramo || this.turno) return;
    const texto = textoFoto(this.palabras, tramo);
    const cuantas = contarPalabras(texto);
    this.lista.replaceChildren();
    if (cuantas < PALABRAS_MINIMAS || soloLetras(texto).length < LETRAS_MINIMAS) {
      this.decir("Señala algunas palabras más: con tan pocas no se sabe cuál es el pasaje.");
      return;
    }
    const turno = this.turno = Symbol();
    this.ocupar("Buscando en el libro…");
    // Buscar ocupa el procesador un instante: antes, que se vea el aviso.
    await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
    let pasajes: PasajeEncontrado[] = [], fallo = false;
    try {
      pasajes = await this.lector.buscarPasaje(texto);
    } catch (error) {
      console.error("No se pudo buscar el pasaje", error);
      fallo = true;
    }
    if (this.turno !== turno) return;
    this.turno = undefined;
    this.actualizar();
    if (fallo) this.decir("No se pudo completar la búsqueda. Vuelve a intentarlo.");
    else if (!pasajes.length) {
      this.decir("No encontré ese pasaje en este libro. Puede ser otra edición o traducción. " +
        "Prueba con otras palabras o repite la foto.");
    } else if (esSeguro(pasajes, cuantas)) await this.ir(pasajes[0]);
    else this.ofrecer(pasajes, cuantas);
  }

  private ofrecer(pasajes: PasajeEncontrado[], cuantas: number) {
    this.decir(pasajes.length > 1 ? "Hay varios sitios parecidos. ¿Cuál es?"
      : cuantas < PALABRAS_SEGURAS ? "Son pocas palabras. ¿Es este?" : "Se parece a este. ¿Es el tuyo?");
    this.lista.replaceChildren(...pasajes.map(pasaje => {
      const li = document.createElement("li");
      const boton = document.createElement("button");
      const lugar = document.createElement("small");
      lugar.textContent = pasaje.capitulo + (pasaje.adelante ? " · más adelante" : "");
      const marca = document.createElement("mark");
      marca.textContent = pasaje.extracto.match;
      boton.append(lugar);
      // Lo que rodea a un pasaje todavía no leído podría contar algo: solo se ve lo de la foto.
      if (pasaje.adelante) boton.append(marca);
      else boton.append("…" + separar(pasaje.extracto.pre), marca, pasaje.extracto.post + "…");
      boton.onclick = () => void this.ir(pasaje);
      li.append(boton);
      return li;
    }));
    this.lista.scrollTop = 0;
  }

  private async ir(pasaje: PasajeEncontrado) {
    if (this.turno) return;
    const turno = this.turno = Symbol();
    this.botonBuscar.disabled = this.botonRepetir.disabled = true;
    let fallo = false;
    try {
      // La selección abre la barra: la pantalla ya tiene que haberse quitado.
      this.dialogo.close();
      await this.lector.proponerPasaje(pasaje.cfi);
    } catch (error) {
      console.error("No se pudo abrir el pasaje", error);
      fallo = true;
    }
    if (this.turno !== turno) return;
    this.turno = undefined;
    if (fallo) {
      this.mostrar();
      this.decir("No se pudo abrir ese pasaje. Vuelve a intentarlo.");
      return;
    }
    this.propuesto = true;
    document.body.toggleAttribute("data-foto", true); // «Foto», junto a «Volver»
  }

  // ---------- La foto: señalar con un dedo, acercar con dos ----------

  /** Encuadra la columna con más palabras: la página que se fotografió, no la vecina. */
  private encuadrar() {
    const { clientWidth: w, clientHeight: h } = this.lienzo;
    if (!this.foto || !w || !h) return;
    const cuenta = new Map<number, number>();
    for (const { columna } of this.palabras) cuenta.set(columna, (cuenta.get(columna) ?? 0) + 1);
    const [principal] = [...cuenta].sort((a, b) => b[1] - a[1])[0] ?? [];
    const suyas = this.palabras.filter(p => p.columna === principal);
    const x0 = suyas.length ? Math.min(...suyas.map(p => p.x)) : 0, y0 = suyas.length ? Math.min(...suyas.map(p => p.y)) : 0;
    const x1 = suyas.length ? Math.max(...suyas.map(p => p.x + p.ancho)) : this.foto.ancho;
    const y1 = suyas.length ? Math.max(...suyas.map(p => p.y + p.alto)) : this.foto.alto;
    const aire = 16;
    const escala = Math.min((w - 2 * aire) / (x1 - x0), (h - 2 * aire) / (y1 - y0), 3);
    this.vista = { escala, x: (w - (x0 + x1) * escala) / 2, y: (h - (y0 + y1) * escala) / 2 };
    this.mover();
  }

  private mover() {
    const { x, y, escala } = this.vista;
    this.hoja.style.transform = `translate(${x}px, ${y}px) scale(${escala})`;
    this.colocarTiradores();
  }

  // Los tiradores miden siempre lo mismo, así que no viven dentro de la foto.
  private colocarTiradores() {
    const tramo = this.tramo;
    this.tiradores.forEach((el, i) => {
      el.hidden = !tramo;
      if (!tramo) return;
      const p = this.palabras[tramo[i]];
      const { x, y, escala } = this.vista;
      el.style.left = x + (p.x + (i ? p.ancho : 0)) * escala + "px";
      el.style.top = y + (p.y + p.alto) * escala + "px";
    });
  }

  private enFoto(ev: PointerEvent): Punto {
    const r = this.lienzo.getBoundingClientRect();
    return { x: (ev.clientX - r.left - this.vista.x) / this.vista.escala, y: (ev.clientY - r.top - this.vista.y) / this.vista.escala };
  }

  private escucharDedos() {
    const dedos = new Map<number, Punto>();
    let inicio: Punto = { x: 0, y: 0 }; // en la pantalla
    let desvio: Punto = { x: 0, y: 0 }; // del dedo a la palabra que se corrige
    let ancla = -1; // la palabra que no se mueve
    let modo: "nada" | "toque" | "arrastre" | "pellizco" = "nada";
    let antes: [number, number] | undefined; // para deshacer lo señalado si llega un segundo dedo

    this.lienzo.addEventListener("pointerdown", ev => {
      if (ev.button || dedos.size >= 2 || this.turno || !this.palabras.length) return;
      ev.preventDefault();
      this.lienzo.setPointerCapture(ev.pointerId);
      dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (dedos.size === 2) {
        if (modo === "arrastre") {
          this.extremos = antes;
          this.actualizar();
        }
        modo = "pellizco";
        return;
      }
      antes = this.extremos;
      inicio = { x: ev.clientX, y: ev.clientY };
      desvio = { x: 0, y: 0 };
      const tirador = this.tiradores.indexOf((ev.target as Element).closest<HTMLElement>(".tirador-foto")!);
      const tramo = this.tramo;
      if (tirador >= 0 && tramo) {
        const p = this.palabras[tramo[tirador]], dedo = this.enFoto(ev);
        ancla = tramo[1 - tirador];
        desvio = { x: p.x + p.ancho / 2 - dedo.x, y: p.y + p.alto / 2 - dedo.y };
        modo = "arrastre";
        return;
      }
      ancla = -1;
      modo = "toque";
    });

    this.lienzo.addEventListener("pointermove", ev => {
      const previo = dedos.get(ev.pointerId);
      if (!previo) return;
      if (modo === "pellizco") {
        const otro = [...dedos].find(([id]) => id !== ev.pointerId)?.[1];
        dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (otro) this.pellizcar(previo, { x: ev.clientX, y: ev.clientY }, otro);
        return;
      }
      if (modo === "toque" && Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) >= UMBRAL) {
        const punto = this.enFoto(ev), escala = this.vista.escala;
        ancla = palabraEn(this.palabras, punto.x - (ev.clientX - inicio.x) / escala, punto.y - (ev.clientY - inicio.y) / escala);
        modo = "arrastre";
      }
      if (modo !== "arrastre") return;
      const { x, y } = this.enFoto(ev);
      this.senalar(ancla, palabraEn(this.palabras, x + desvio.x, y + desvio.y, this.palabras[ancla].columna));
    });

    const soltar = (ev: PointerEvent) => {
      if (!dedos.delete(ev.pointerId)) return;
      if (modo === "toque" && ev.type === "pointerup") {
        const { x, y } = this.enFoto(ev);
        const tocada = palabraEn(this.palabras, x, y);
        const tramo = this.tramo;
        // El primer toque señala una palabra; el siguiente lleva hasta ahí el extremo más cercano.
        if (!tramo || this.palabras[tramo[0]].columna !== this.palabras[tocada].columna) this.senalar(tocada, tocada);
        else if (Math.abs(tocada - tramo[0]) < Math.abs(tocada - tramo[1])) this.senalar(tocada, tramo[1]);
        else this.senalar(tramo[0], tocada);
      }
      // Tras un pellizco, el dedo que queda no empieza a señalar.
      modo = dedos.size ? "pellizco" : "nada";
    };
    this.lienzo.addEventListener("pointerup", soltar);
    this.lienzo.addEventListener("pointercancel", soltar);
  }

  /** Un dedo pasó de `previo` a `ahora` con el otro quieto: lo que hay entre los dos los sigue. */
  private pellizcar(previo: Punto, ahora: Punto, otro: Punto) {
    const r = this.lienzo.getBoundingClientRect();
    const cambio = Math.max(24, Math.hypot(ahora.x - otro.x, ahora.y - otro.y)) /
      Math.max(24, Math.hypot(previo.x - otro.x, previo.y - otro.y));
    const escala = Math.max(0.1, Math.min(6, this.vista.escala * cambio));
    const real = escala / this.vista.escala;
    const mx = (previo.x + otro.x) / 2 - r.left, my = (previo.y + otro.y) / 2 - r.top;
    this.vista = {
      escala,
      x: (ahora.x + otro.x) / 2 - r.left - (mx - this.vista.x) * real,
      y: (ahora.y + otro.y) / 2 - r.top - (my - this.vista.y) * real,
    };
    this.mover();
  }
}

/** Entre dos párrafos el EPUB no trae ningún espacio: «…la hora.Y entonces…». */
const separar = (antes: string) => antes.replace(/[\p{L}\p{N}.,;:!?…»”)]$/u, "$& ");

/** Un pasaje largo se reconoce por cómo empieza y cómo termina. */
function resumir(texto: string) {
  return texto.length <= 120 ? texto : texto.slice(0, 60).trimEnd() + " … " + texto.slice(-50).trimStart();
}

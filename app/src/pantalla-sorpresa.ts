// «Una nota te encuentra». En la pestaña NOTAS, un mazo de fichas: una nota a la vez, elegida
// al azar en el tiempo (core/sorpresa.ts). Deslizar la ficha saca otra; deslizar al revés
// devuelve la anterior, para que ninguna se escape por ir deprisa.
// En LIBROS, una vez al día, asoma una fichita con una de ellas.
import { anotarVista, cargarVistas, listarLibros, listarNotas } from "./almacen";
import { estadoSync } from "./almacen-sync";
import { nombresDeEquipos } from "./avance-de-otro";
import { diaLocal } from "./core/lecturas";
import { sinMarkdown } from "./core/mapa";
import type { Libro } from "./core/modelo";
import type { Nota } from "./core/notas";
import { elegirNota, puedeEncontrarte, relato } from "./core/sorpresa";
import { markdownAHtml } from "./markdown";
import { colorDeTrazo } from "./tema-libro";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const CLAVE_DIARIA = "mi-lector.sorpresa-diaria";
// La fichita trae recuerdos: lo que se escribió esta semana todavía está fresco.
const DIAS_PARA_RECORDAR = 7;
const SOLTAR_PX = 70; // cuánto hay que deslizar la ficha para cambiarla

interface Diaria { dia: string; id: string; cerrada?: boolean }

export class PantallaSorpresa {
  private vista = $("vista-notas");
  private mazo = $("mazo");
  private ficha = $("nota-te-encontro");
  private fichita = $("sorpresa-diaria");
  private notas = new Map<string, Nota>();
  private vistas = new Map<string, string>(); // cuándo salió cada una por última vez
  private libros = new Map<string, Libro>();
  // Las fichas que han salido desde que se abrió la app, y cuál se está viendo.
  private salidas: string[] = [];
  private lugar = -1;
  private portada?: string;
  private ocupada = false;

  constructor(
    private dispositivo: Promise<string>,
    private leer: (nota: Nota) => void,
    private irANotas: () => void,
  ) {
    $("btn-otra-nota").onclick = () => void this.pasar(1);
    $("btn-ir-a-nota").onclick = () => { if (this.actual) this.leer(this.actual); };
    $("btn-abrir-sorpresa").onclick = () => void this.abrirDiaria();
    $("btn-cerrar-sorpresa").onclick = () => this.cerrarDiaria();
    document.addEventListener("keydown", ev => {
      if (!this.visible || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      // En las pestañas, las flechas cambian de pestaña.
      if ((ev.target as Element).closest?.("[role=tab], input, textarea")) return;
      if (ev.key === "ArrowRight") void this.pasar(1);
      else if (ev.key === "ArrowLeft") void this.pasar(-1);
    });
    this.escucharDedo();
  }

  private get visible() {
    return document.body.dataset.vista === "biblioteca" && !this.vista.hidden && !this.vista.hasAttribute("data-fichero");
  }

  private get actual() {
    return this.notas.get(this.salidas[this.lugar]);
  }

  /** Al entrar a NOTAS desde LIBROS, otra nota te encuentra. */
  async entrar() {
    this.mazo.hidden = true; // que no se vea un instante la ficha de antes
    await this.cargar();
    if (!this.sacar()) this.lugar = this.salidas.length - 1;
    await this.pintar();
  }

  /** Al volver de un libro o al llegar cambios de Drive: la misma ficha, con lo que tenga ahora. */
  async actualizar() {
    await this.cargar();
    this.asomar();
    if (this.vista.hidden) return;
    if (!this.actual) this.sacar();
    await this.pintar();
  }

  private async cargar() {
    const [notas, libros] = await Promise.all([listarNotas(), listarLibros()]);
    this.libros = new Map(libros.map(l => [l.libroId, l]));
    // Las notas de un libro que se quitó de este equipo se conservan, pero aquí no se pueden abrir.
    this.notas = new Map(notas.filter(n => puedeEncontrarte(n) && this.libros.has(n.libroId)).map(n => [n.id, n]));
    this.vistas = new Map(Object.entries(await cargarVistas()));
    const en = this.salidas[this.lugar];
    this.salidas = this.salidas.filter(id => this.notas.has(id));
    this.lugar = this.salidas.indexOf(en);
  }

  private anotar(id: string) {
    // Siempre después de la anterior, aunque salgan dos en el mismo instante o el reloj se
    // atrase: si dos parecieran «la última», «Otra» no tendría cuál sacar.
    const ultima = Math.max(0, ...[...this.vistas.values()].map(v => Date.parse(v) || 0));
    const cuando = new Date(Math.max(Date.now(), ultima + 1)).toISOString();
    this.vistas.set(id, cuando);
    void anotarVista(id, cuando).catch(error => console.warn("No se pudo recordar la nota mostrada", error));
  }

  /** Saca una nota nueva del mazo. Devuelve false si no queda otra. */
  private sacar() {
    // Si solo hay una nota y ya se vio otro día, sigue siendo ella quien te recibe.
    const unica = this.salidas.length ? undefined : this.notas.values().next().value;
    const nota = elegirNota([...this.notas.values()], this.vistas, new Date()) ?? unica;
    if (!nota) return false;
    this.poner(nota.id);
    return true;
  }

  private poner(id: string) {
    this.salidas = [...this.salidas.filter(s => s !== id), id];
    this.lugar = this.salidas.length - 1;
    this.anotar(id);
  }

  /** 1: la siguiente (otra vez, si se había vuelto atrás, o una nueva). −1: la anterior. */
  private async pasar(sentido: 1 | -1, desde = 0) {
    if (this.ocupada) return;
    this.ocupada = true;
    try {
      const antes = this.salidas[this.lugar];
      if (sentido < 0 && this.lugar > 0) this.lugar--;
      else if (sentido > 0 && this.lugar < this.salidas.length - 1) this.lugar++;
      // Sin una anterior, deslizar hacia cualquier lado también saca otra: el gesto nunca falla.
      else if (!this.sacar()) return void this.volverASuSitio(desde);
      if (this.salidas[this.lugar] === antes) return void this.volverASuSitio(desde);
      await this.mover([
        { transform: `translateX(${desde}px) rotate(${desde / 40}deg)`, opacity: 1 },
        { transform: `translateX(${-sentido * 110}%) rotate(${-sentido * 7}deg)`, opacity: 0 },
      ], 170, "ease-in");
      this.ficha.style.transform = "";
      await this.pintar();
      // Sin esperarla: quien va deprisa puede pasar otra mientras esta termina de subir.
      void this.mover([
        { transform: "translateY(7px) scale(.975)", opacity: 0.3 }, { transform: "none", opacity: 1 },
      ], 190, "ease-out");
    } finally {
      this.ocupada = false;
    }
  }

  private volverASuSitio(desde: number) {
    this.ficha.style.transform = "";
    return this.mover([{ transform: `translateX(${desde}px) rotate(${desde / 40}deg)` }, { transform: "none" }], 180, "ease-out");
  }

  private async mover(cuadros: Keyframe[], duration: number, easing: string) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    await this.ficha.animate(cuadros, { duration, easing }).finished.catch(() => undefined);
  }

  // El gesto vertical sigue siendo del navegador (una cita larga se recorre); el horizontal, de la ficha.
  private escucharDedo() {
    let dedo: { id: number; x: number; t: number } | undefined;
    let dx = 0;
    this.ficha.addEventListener("pointerdown", ev => {
      if (ev.pointerType === "mouse" || this.ocupada || !ev.isPrimary) return;
      dedo = { id: ev.pointerId, x: ev.clientX, t: ev.timeStamp };
      dx = 0;
    });
    this.ficha.addEventListener("pointermove", ev => {
      if (ev.pointerId !== dedo?.id) return;
      const mueve = ev.clientX - dedo.x;
      if (!dx && Math.abs(mueve) < 8) return;
      if (!dx) this.ficha.setPointerCapture(ev.pointerId);
      dx = mueve || 1;
      this.ficha.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    });
    const soltar = (ev: PointerEvent) => {
      if (ev.pointerId !== dedo?.id) return;
      const rapido = Math.abs(dx) > 24 && Math.abs(dx) / Math.max(1, ev.timeStamp - dedo.t) > 0.5;
      dedo = undefined;
      if (!dx) return;
      if (ev.type === "pointerup" && (Math.abs(dx) > SOLTAR_PX || rapido)) void this.pasar(dx < 0 ? 1 : -1, dx);
      else void this.volverASuSitio(dx);
    };
    this.ficha.addEventListener("pointerup", soltar);
    this.ficha.addEventListener("pointercancel", soltar);
  }

  private async pintar() {
    const nota = this.actual;
    this.mazo.hidden = $("acciones-encuentro").hidden = !nota;
    $("sin-notas").hidden = !!nota;
    if (!nota) return;
    const sola = this.notas.size < 2;
    this.mazo.toggleAttribute("data-sola", sola);
    $("btn-otra-nota").hidden = sola;

    const libro = this.libros.get(nota.libroId)!;
    $("encontro-titulo").textContent = libro.titulo;
    $("encontro-autor").textContent = libro.autor;
    this.ficha.style.setProperty("--color-libro", libro.color ?? "");
    const portada = $<HTMLImageElement>("encontro-portada");
    if (this.portada) URL.revokeObjectURL(this.portada);
    this.portada = libro.portada && URL.createObjectURL(libro.portada);
    portada.hidden = !this.portada;
    if (this.portada) portada.src = this.portada;

    // La cita es la voz del libro y el texto, la tuya. Quien esté solo ocupa toda la ficha.
    const cita = nota.tipo === "marcador" ? "" : nota.ancla?.cita.replace(/\s+/g, " ").trim() ?? "";
    const texto = nota.contenido.trim();
    $("encontro-cita").hidden = !cita;
    const q = $("encontro-cita").firstElementChild as HTMLElement;
    q.textContent = cita;
    q.className = nota.estilo ?? (nota.color ? "fondo" : "");
    const color = nota.color && /^#[0-9a-f]{6}$/i.test(nota.color) ? nota.color : "";
    this.ficha.style.setProperty("--c", color || "transparent");
    this.ficha.style.setProperty("--t", color ? colorDeTrazo(color) : "currentColor");
    $("encontro-texto").hidden = !texto;
    $("encontro-texto").innerHTML = markdownAHtml(texto);
    const largo = (cita || texto).length;
    this.ficha.dataset.largo = largo < 140 ? "corto" : largo < 380 ? "medio" : "largo";

    const equipos = nombresDeEquipos((await estadoSync().catch(() => undefined))?.copias ?? []);
    const otro = nota.dispositivoId === await this.dispositivo ? undefined : equipos.get(nota.dispositivoId);
    if (this.actual !== nota) return; // mientras se consultaba, salió otra
    $("encontro-relato").textContent = relato(nota, new Date(), otro);
    this.vista.scrollTop = 0;
  }

  // ——— La fichita diaria en LIBROS ———

  private leerDiaria(): Diaria | undefined {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_DIARIA) ?? "null") ?? undefined;
    } catch {
      return undefined;
    }
  }

  private asomar() {
    const hoy = diaLocal(new Date());
    let diaria = this.leerDiaria();
    if (diaria?.dia !== hoy) {
      const limite = Date.now() - DIAS_PARA_RECORDAR * 86_400_000;
      const recuerdos = [...this.notas.values()].filter(n => Date.parse(n.creadoEn) < limite);
      const nota = elegirNota(recuerdos, this.vistas, new Date());
      this.fichita.hidden = !nota;
      if (!nota) return;
      diaria = { dia: hoy, id: nota.id };
      localStorage.setItem(CLAVE_DIARIA, JSON.stringify(diaria));
      this.anotar(nota.id);
    }
    const nota = diaria.cerrada ? undefined : this.notas.get(diaria.id);
    this.fichita.hidden = !nota;
    if (!nota) return;
    const cita = nota.tipo === "marcador" ? "" : nota.ancla?.cita.trim();
    $("sorpresa-extracto").textContent = cita ? `«${cita}»` : sinMarkdown(nota.contenido);
    $("sorpresa-libro").textContent = this.libros.get(nota.libroId)!.titulo;
    this.fichita.style.setProperty("--c", nota.color ?? "var(--tinta)");
  }

  private cerrarDiaria() {
    const diaria = this.leerDiaria();
    if (diaria) localStorage.setItem(CLAVE_DIARIA, JSON.stringify({ ...diaria, cerrada: true }));
    this.fichita.hidden = true;
    return diaria?.id;
  }

  private async abrirDiaria() {
    const id = this.cerrarDiaria();
    if (id) this.poner(id);
    this.irANotas();
    await this.pintar();
  }
}

// «Todas tus notas», dentro de la pestaña NOTAS. Se llega desde la nota que te encuentra y con
// «Volver» se regresa a ella. Tocar una ficha es una visita al libro, como «Leer ahí»: al regresar,
// el fichero sigue donde estaba, con su búsqueda.
import { listarLibros, listarNotas } from "./almacen";
import { construirFichero, faltanLibros, filtrarFichero, type FichaNota } from "./core/fichero";
import type { TipoFiltro } from "./core/mapa";
import type { Nota } from "./core/notas";
import { LetraAMano, type FuenteEscrita } from "./letra-a-mano";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const TANDA = 50; // fichas que se dibujan de una vez; las demás, al acercarse al final

export class PantallaFichero {
  private vista = $("vista-notas");
  private hoja = $("fichero-notas");
  private lista = $("lista-fichero");
  private boton = $("btn-todas-las-notas");
  private buscar = $<HTMLInputElement>("buscar-fichero");
  private libro = $<HTMLSelectElement>("filtro-libro");
  private filtrar = $("btn-filtrar-fichero");
  private panel = $("filtros-fichero");
  private tipos = Array.from($("tipos-fichero").querySelectorAll("button"));
  private final = document.createElement("div");

  private fichas: FichaNota[] = [];
  private visibles: FichaNota[] = [];
  private dibujadas = 0;
  private firma = "";
  private lectura = 0;
  private visitada?: { id: string; altura: number }; // la ficha que se tocó y dónde estaba en la pantalla
  private letra: LetraAMano;
  // Lo que midió la letra de cada nota: guarda su sitio mientras no está dibujada, para que la
  // lista no dé un salto al llegar.
  private altos = new Map<string, number>();
  private vigia: IntersectionObserver;

  constructor(private escritas: FuenteEscrita & { preparadas(): Promise<void> }, private leer: (nota: Nota) => void) {
    this.letra = new LetraAMano(escritas);
    // Con cientos de notas solo se dibuja lo que está cerca de la pantalla, y una hoja a mano que
    // se aleja suelta su dibujo: juntos ocuparían demasiada memoria en la tablet.
    this.vigia = new IntersectionObserver(avisos => {
      for (const { target, isIntersecting } of avisos) {
        if (target === this.final) { if (isIntersecting) this.dibujarMas(); }
        else if (isIntersecting) this.ponerLetra(target as HTMLElement);
        else this.quitarLetra(target as HTMLElement);
      }
    }, { root: this.hoja, rootMargin: "100% 0px" });

    this.boton.onclick = () => this.abrir();
    $("btn-volver-encuentro").onclick = () => this.cerrar();
    this.buscar.oninput = () => this.pintar();
    // La primera pulsación de Esc borra lo buscado; la siguiente vuelve a la nota.
    this.buscar.onkeydown = ev => {
      if (ev.key !== "Escape" || !this.buscar.value) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.buscar.value = "";
      this.pintar();
    };
    this.libro.onchange = () => this.pintar();
    this.filtrar.onclick = () => this.mostrarFiltros(this.panel.hidden !== false);
    for (const b of this.tipos) {
      b.onclick = () => {
        b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
        this.pintar();
      };
    }
    this.lista.onclick = ev => {
      const fila = (ev.target as Element).closest<HTMLElement>(".ficha-nota");
      const ficha = this.visibles.find(f => f.nota.id === fila?.dataset.notaId);
      if (!fila || !ficha) return;
      this.visitada = { id: ficha.nota.id, altura: fila.getBoundingClientRect().top };
      this.leer(ficha.nota);
    };
  }

  private get abierto() {
    return !this.hoja.hidden;
  }

  /** Al entrar a NOTAS desde LIBROS, lo primero siempre es la nota que te encuentra. */
  async entrar() {
    this.cerrar();
    await this.actualizar();
  }

  /** Al volver de un libro o al llegar cambios de Drive o de Las notas. */
  async actualizar() {
    if (this.vista.hidden || document.body.dataset.vista !== "biblioteca") return;
    const turno = ++this.lectura;
    const [notas, libros] = await Promise.all([listarNotas(), listarLibros(), this.escritas.preparadas()]);
    if (turno !== this.lectura) return;
    const porId = new Map(libros.map(l => [l.libroId, l]));
    const conTinta = (n: Nota) => this.escritas.conTinta(n);
    this.fichas = construirFichero(notas, porId, conTinta, new Date());
    const faltan = faltanLibros(notas, porId, conTinta);
    $("fichero-libros-ausentes").hidden = !faltan;
    this.boton.hidden = !this.fichas.length && !faltan;
    if (!this.abierto) return;
    // Si nada cambió no se toca la lista: volver a dibujarla movería lo que se está mirando.
    const lugar = this.hoja.scrollTop;
    if (this.firma !== this.firmar()) {
      this.pintar(this.dibujadas);
      this.hoja.scrollTop = lugar;
    }
    this.volverALaFicha();
  }

  // Al regresar de un libro, la ficha que se tocó queda donde estaba. No basta con recordar cuánto se
  // había bajado: las fichas fuera de la pantalla ocupan un alto aproximado hasta que se ven.
  private volverALaFicha() {
    const { id, altura } = this.visitada ?? {};
    this.visitada = undefined;
    const fila = Array.from(this.lista.querySelectorAll<HTMLElement>(".ficha-nota")).find(f => f.dataset.notaId === id);
    if (!fila) return;
    const colocar = () => { this.hoja.scrollTop += fila.getBoundingClientRect().top - altura!; };
    colocar();
    requestAnimationFrame(colocar); // las vecinas ya tienen su alto verdadero
    fila.querySelector("button")!.focus({ preventScroll: true });
  }

  private abrir() {
    this.hoja.hidden = false;
    this.vista.toggleAttribute("data-fichero", true);
    this.pintar();
    $("btn-volver-encuentro").focus({ preventScroll: true });
  }

  /** Vuelve a la nota que te encontró. Devuelve false si el fichero no estaba a la vista. */
  cerrar() {
    if (!this.abierto || this.vista.hidden || document.body.dataset.vista !== "biblioteca") return false;
    this.hoja.hidden = true;
    this.vista.removeAttribute("data-fichero");
    this.vigia.disconnect();
    this.letra.vaciar();
    this.altos.clear();
    this.lista.replaceChildren();
    this.buscar.value = this.libro.value = "";
    this.visitada = undefined;
    for (const b of this.tipos) b.setAttribute("aria-pressed", "false");
    this.mostrarFiltros(false);
    this.boton.focus({ preventScroll: true });
    return true;
  }

  // Todo lo que cambia lo que se ve. La página a mano entra con su marca: cambia si cambia la letra.
  private firmar() {
    return JSON.stringify(this.fichas.map(f => [f.nota.id, f.nota.version, f.titulo, f.epoca,
      f.aMano && this.escritas.paginas(f.nota).map(p => p.marca)]));
  }

  private mostrarFiltros(abierto: boolean) {
    this.panel.hidden = !abierto;
    this.filtrar.setAttribute("aria-expanded", String(abierto));
  }

  private pintar(cuantas = TANDA) {
    this.firma = this.firmar();
    this.pintarLibros();
    const tipos = this.tipos.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.dataset.tipo as TipoFiltro);
    this.filtrar.classList.toggle("con-filtros", !!tipos.length || !!this.libro.value);
    this.visibles = filtrarFichero(this.fichas, { texto: this.buscar.value, libroId: this.libro.value, tipos });
    $("fichero-sin-resultados").hidden = this.visibles.length > 0 || !this.fichas.length;
    this.vigia.disconnect();
    this.lista.replaceChildren();
    this.hoja.scrollTop = 0;
    this.dibujadas = 0;
    this.dibujarMas(Math.max(TANDA, cuantas));
  }

  // Con un solo libro no hay nada que elegir.
  private pintarLibros() {
    const elegido = this.libro.value;
    const libros = [...new Map(this.fichas.map(f => [f.nota.libroId, f.titulo]))].sort((a, b) => a[1].localeCompare(b[1], "es"));
    this.libro.replaceChildren(new Option("Todos los libros", ""), ...libros.map(([id, titulo]) => new Option(titulo, id)));
    this.libro.value = libros.some(([id]) => id === elegido) ? elegido : "";
    this.libro.hidden = libros.length < 2;
  }

  private dibujarMas(cuantas = TANDA) {
    const tanda = this.visibles.slice(this.dibujadas, this.dibujadas + cuantas);
    this.dibujadas += tanda.length;
    this.final.remove();
    for (const f of tanda) {
      let grupo = this.lista.lastElementChild as HTMLElement | null;
      if (grupo?.dataset.epoca !== f.epoca) {
        grupo = elemento("section");
        grupo.dataset.epoca = f.epoca;
        grupo.append(elemento("h3", "", f.epoca), elemento("ol"));
        this.lista.append(grupo);
      }
      const fila = dibujarFicha(f);
      grupo.lastElementChild!.append(fila);
      if (f.aMano) {
        reservar(huecoDe(fila), this.altos.get(f.nota.id));
        this.vigia.observe(fila);
      }
    }
    // Se vigila de nuevo en cada tanda: si el final sigue cerca, avisa otra vez.
    this.vigia.unobserve(this.final);
    if (this.dibujadas < this.visibles.length) {
      this.lista.append(this.final);
      this.vigia.observe(this.final);
    }
  }

  private ponerLetra(fila: HTMLElement) {
    const hueco = huecoDe(fila);
    void this.letra.colocar(fila, id => this.visibles.find(f => f.nota.id === id)?.nota).then(() => {
      if (!hueco.classList.contains("lista")) return;
      reservar(hueco, undefined);
      if (hueco.offsetHeight) this.altos.set(fila.dataset.notaId!, hueco.offsetHeight);
    });
  }

  private quitarLetra(fila: HTMLElement) {
    const hueco = huecoDe(fila);
    // Con un libro abierto todo el fichero está oculto: las pocas que quedan esperan el regreso.
    if (!hueco.offsetHeight) return;
    this.letra.soltar(fila.dataset.notaId!);
    if (!hueco.classList.contains("lista")) return;
    reservar(hueco, hueco.offsetHeight);
    hueco.classList.remove("lista", "varias");
    hueco.textContent = "Escrita a mano";
  }
}

const huecoDe = (fila: HTMLElement) => fila.querySelector<HTMLElement>("[data-hoja]")!;
const reservar = (hueco: HTMLElement, alto?: number) => { hueco.style.minHeight = alto ? alto + "px" : ""; };

// La cita es la voz del libro; el texto y la letra a mano, la tuya. Un subrayado solo no lleva
// rótulo: su cita lo dice todo.
function dibujarFicha({ nota, titulo, cita, texto, aMano, dia }: FichaNota) {
  const fila = elemento("li", "ficha-nota");
  fila.dataset.notaId = nota.id;
  fila.dataset.libro = nota.libroId;
  fila.dataset.tipo = nota.tipo;
  const boton = elemento("button");
  if (nota.color) boton.style.setProperty("--color", nota.color);
  const rotulo = {
    subrayado: "", nota_margen: "Al margen", nota_capitulo: nota.capitulo || "Capítulo",
    marcador: ["Marcador", nota.capitulo].filter(Boolean).join(" · "), nota_libro: "Cuaderno", consulta: "",
  }[nota.tipo];
  if (rotulo) boton.append(elemento("small", "", rotulo));
  if (cita) boton.append(elemento("q", "", cita));
  const voz = elemento("span", "ficha-voz");
  if (texto) voz.append(elemento("span", "ficha-texto", texto));
  if (aMano) {
    const hueco = elemento("span", "letra-fichero", "Escrita a mano");
    hueco.dataset.hoja = nota.id;
    hueco.dataset.corte = "lista";
    voz.append(hueco);
  }
  if (voz.childElementCount) boton.append(voz);
  const pie = elemento("span", "ficha-pie");
  pie.append(elemento("cite", "", titulo));
  if (dia) pie.append(elemento("time", "", dia));
  boton.append(pie);
  fila.append(boton);
  return fila;
}

function elemento(etiqueta: string, clase = "", texto = "") {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}

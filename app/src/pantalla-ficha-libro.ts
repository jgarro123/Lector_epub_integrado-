// La ficha de un libro: qué libro es, por dónde vas y tu historia con él. Primero lo útil; los
// demás datos del EPUB quedan plegados. Qué frases se cuentan lo decide core/ficha-libro.ts.
import { cargarFicha, completarFicha, marcarTerminado, type LeerDatos } from "./biblioteca";
import { autoresDe, type Experiencia } from "./core/biblioteca";
import { contarHistoria, nombreIdioma, textoPaginas, textoTamano } from "./core/ficha-libro";
import type { Libro } from "./core/modelo";
import type { Nota } from "./core/notas";
import { estadoSync } from "./almacen-sync";
import { nombresDeEquipos } from "./avance-de-otro";
import { signatura } from "./ficha";
import { abrirHoja, cerrarHoja } from "./hojas";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export interface AccionesFicha {
  abrir(libroId: string): void;
  verNotas(libroId: string): void;
  verAutor(nombre: string): void;
  quitar(libroId: string): Promise<void>;
  alCambiar(): Promise<void>; // la marca de terminado cambia también la tarjeta
  leerDatos: LeerDatos;
  conTinta(nota: Nota): boolean;
}

export class PantallaFichaLibro {
  private hoja = $("hoja-libro");
  private quitar = $<HTMLButtonElement>("btn-quitar-libro");
  private terminado = $<HTMLButtonElement>("btn-terminado");
  private sinopsis = $("sinopsis-libro");
  private libro?: Libro;
  private portada?: string; // la dirección temporal de la imagen, para liberarla
  private armado?: ReturnType<typeof setTimeout>;
  private turno = 0; // si se abre otra ficha mientras se lee esta, manda la última

  constructor(private dispositivo: Promise<string>, private acciones: AccionesFicha) {
    const conLibro = (hacer: (id: string) => void) => () => {
      const id = this.libro?.libroId;
      if (id) hacer(id);
    };
    $("btn-cerrar-ficha-libro").onclick = () => this.cerrar();
    $("btn-abrir-libro").onclick = conLibro(id => { this.cerrar(); acciones.abrir(id); });
    $("btn-notas-libro").onclick = conLibro(id => { this.cerrar(); acciones.verNotas(id); });
    this.terminado.onclick = conLibro(id => void this.alternarTerminado(id));
    this.quitar.onclick = conLibro(id => void this.pedirQuitar(id));
    $("btn-sinopsis-libro").onclick = () => this.desplegarSinopsis(!this.sinopsis.hasAttribute("data-entera"));
    // Tocar fuera la cierra, sin abrir de paso el libro que hubiera debajo. Otro botón de ficha sí responde.
    document.addEventListener("click", ev => {
      const donde = ev.target as Element;
      if (this.hoja.hidden || this.hoja.contains(donde) || donde.closest(".btn-info-libro")) return;
      this.cerrar();
      if (!donde.closest("#biblioteca")) return;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
  }

  async abrir(libroId: string) {
    this.desarmar();
    if (!await this.cargar(libroId)) return;
    this.desplegarSinopsis(false);
    $<HTMLDetailsElement>("mas-datos-libro").open = false;
    this.hoja.scrollTop = 0;
    abrirHoja(this.hoja, () => this.alCerrar());
    $("btn-cerrar-ficha-libro").focus({ preventScroll: true });
    // Si se añadió con una versión anterior y aún no le ha tocado el turno, este va primero.
    if (!this.libro?.datos && await completarFicha(libroId, this.acciones.leerDatos).catch(error => {
      console.warn("No se pudieron leer los datos del libro", error);
      return false;
    })) await this.actualizar();
  }

  /** Llegaron cambios de Drive o se completaron los datos, con la ficha delante. */
  async actualizar() {
    const id = this.libro?.libroId;
    if (this.hoja.hidden || !id) return;
    if (await this.cargar(id) === false) this.cerrar(); // el libro ya no está en este dispositivo
  }

  /** Devuelve false si no había nada que cerrar. */
  cerrar(): boolean {
    if (this.hoja.hidden) return false;
    cerrarHoja();
    return true;
  }

  private alCerrar() {
    this.turno++;
    this.desarmar();
    const id = this.libro?.libroId;
    this.libro = undefined;
    // La tarjeta pudo redibujarse entretanto: se busca por el libro y no por el botón que se tocó.
    if (id) document.querySelector<HTMLElement>(`.libro[data-libro-id="${id}"] .btn-info-libro`)?.focus({ preventScroll: true });
  }

  /** Undefined si entretanto se pidió otra cosa; false si el libro no está. */
  private async cargar(libroId: string): Promise<boolean | undefined> {
    const turno = ++this.turno;
    const [ficha, aqui, sync] = await Promise.all([
      cargarFicha(libroId, n => this.acciones.conTinta(n)), this.dispositivo, estadoSync(),
    ]);
    if (turno !== this.turno) return undefined;
    if (!ficha) return false;
    this.libro = ficha.libro;
    this.pintarLibro(ficha.libro);
    this.pintarHistoria(ficha.experiencia, aqui, nombresDeEquipos(sync?.copias ?? []));
    return true;
  }

  private pintarLibro(libro: Libro) {
    const datos = libro.datos ?? {};
    $("nombre-libro").textContent = libro.titulo;
    this.pintarPortada(libro);
    const autores = autoresDe(libro).map(nombre => {
      const boton = document.createElement("button");
      boton.textContent = nombre;
      boton.setAttribute("aria-label", "Ver los libros de " + nombre);
      boton.onclick = () => { this.cerrar(); this.acciones.verAutor(nombre); };
      return boton;
    });
    $("autores-libro").replaceChildren(...autores);
    dato("edicion", [datos.editorial, datos.publicado].filter(Boolean).join(", "));
    dato("paginas", datos.paginas ? textoPaginas(datos.paginas) : "");

    $("parrafos-sinopsis").replaceChildren(...(datos.sinopsis ?? "").split("\n").filter(Boolean).map(texto => {
      const p = document.createElement("p");
      p.textContent = texto; // siempre como texto: la escribió la editorial, no la app
      return p;
    }));
    this.sinopsis.hidden = !datos.sinopsis;
    $("btn-sinopsis-libro").hidden = (datos.sinopsis?.length ?? 0) < 280;

    const otros: [string, string, string | undefined][] = [
      ["temas", "Temas", datos.temas?.join(" · ")],
      ["idioma", "Idioma", libro.idioma && nombreIdioma(libro.idioma)],
      ["capitulos", "Capítulos", datos.capitulos?.toString()],
      ["identificador", datos.isbn ? "ISBN" : "Identificador", datos.isbn ?? datos.identificador],
      ["tamano", "Archivo", textoTamano(libro.tamano)],
      ["signatura", "Signatura", signatura(libro.libroId)],
    ];
    $("lista-datos-libro").replaceChildren(...otros.filter(([, , valor]) => valor).flatMap(([nombre, rotulo, valor]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = rotulo;
      dd.textContent = valor!;
      dd.dataset.dato = nombre;
      return [dt, dd];
    }));
  }

  private pintarPortada(libro: Libro) {
    this.liberarPortada();
    const caja = $("portada-libro");
    caja.style.setProperty("--color-libro", libro.color ?? "");
    if (!libro.portada) {
      const lomo = document.createElement("div");
      lomo.className = "portada portada-vacia";
      lomo.textContent = libro.titulo;
      return caja.replaceChildren(lomo);
    }
    const img = document.createElement("img");
    img.className = "portada";
    img.alt = "";
    img.src = this.portada = URL.createObjectURL(libro.portada);
    caja.replaceChildren(img);
  }

  private liberarPortada() {
    if (this.portada) URL.revokeObjectURL(this.portada);
    this.portada = undefined;
  }

  private pintarHistoria(e: Experiencia, aqui: string, nombres: ReadonlyMap<string, string>) {
    // Si solo se ha leído aquí, no hace falta decirlo.
    const equipos = e.dispositivos.some(id => id !== aqui)
      ? [...new Set(e.dispositivos.map(id => nombres.get(id) ?? (id === aqui ? "este dispositivo" : "otro dispositivo")))] : [];
    $("historia-libro").replaceChildren(...contarHistoria(e, new Date(), equipos).map(({ dato, texto }) => {
      const p = document.createElement("p");
      p.dataset.dato = dato;
      p.textContent = texto;
      return p;
    }));
    const terminado = e.estado === "terminado";
    this.hoja.dataset.estado = e.estado;
    $("sello-terminado").hidden = !terminado;
    this.terminado.textContent = terminado ? "Quitar la marca de terminado" : "Marcar como terminado";
    // Con el libro sin marcas, el cajón no tendría nada que enseñar.
    $("btn-notas-libro").hidden = !(e.subrayados || e.notas || e.marcadores);
  }

  private async alternarTerminado(id: string) {
    this.terminado.disabled = true;
    try {
      await marcarTerminado(id, !this.libro?.terminadoEn);
      await this.actualizar();
      await this.acciones.alCambiar();
    } catch (error) {
      console.error("No se pudo guardar la marca de terminado", error);
    } finally {
      this.terminado.disabled = false;
    }
  }

  private desplegarSinopsis(entera: boolean) {
    this.sinopsis.toggleAttribute("data-entera", entera);
    const boton = $("btn-sinopsis-libro");
    boton.textContent = entera ? "Leer menos" : "Leer más";
    boton.setAttribute("aria-expanded", String(entera));
  }

  // Quitar pide confirmación en dos toques: el primero arma el botón, el segundo quita.
  private async pedirQuitar(id: string) {
    if (!this.armado) {
      this.quitar.textContent = "¿Quitar de este dispositivo? Tus notas se conservan";
      this.quitar.classList.add("armado");
      this.armado = setTimeout(() => this.desarmar(), 4000);
      return;
    }
    this.cerrar();
    await this.acciones.quitar(id);
  }

  private desarmar() {
    clearTimeout(this.armado);
    this.armado = undefined;
    this.quitar.textContent = "Quitar de este dispositivo";
    this.quitar.classList.remove("armado");
  }
}

/** Escribe un dato en su sitio. Si el libro no lo trae, el renglón desaparece. */
function dato(nombre: string, texto: string) {
  const el = document.querySelector<HTMLElement>(`#hoja-libro [data-dato="${nombre}"]`)!;
  el.textContent = texto;
  el.hidden = !texto;
}

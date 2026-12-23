// Pantalla de la biblioteca: las tarjetas de los libros, del último leído al más antiguo.
// Solo dibuja y avisa de lo que toca la persona; qué hacer (abrir, ver la ficha) lo decide main.ts.
// Buscar, filtrar y ordenar es cosa de buscador-libros.ts.
//
// El aspecto final (cuadrícula, colores, tipografía) lo define el trabajo de diseño
// (docs/diseno.md): aquí el marcado es semántico y con clases claras para poder vestirlo.
import { cargarBiblioteca } from "./biblioteca";
import { BuscadorLibros } from "./buscador-libros";
import { archivosLocales } from "./almacen-sync";
import { cargarLibro } from "./almacen";
import type { EstadoDescarga } from "./cola-descargas";
import { filtroDe, type LibroConProgreso } from "./core/biblioteca";
import { signatura } from "./ficha";

export interface AccionesBiblioteca {
  abrir(libroId: string): void;
  estadoDescarga(libroId: string): EstadoDescarga | undefined;
  verFicha(libroId: string): void;
}

export class PantallaBiblioteca {
  private urlsPortadas: string[] = []; // para liberar la memoria de las portadas al redibujar
  private indicadores = new Map<string, (estado: EstadoDescarga | "local") => void>();
  private libros: LibroConProgreso[] = [];
  // Las tarjetas ya hechas: buscar solo las quita y las pone, sin volver a cargar las portadas.
  private tarjetas = new Map<string, HTMLElement>();
  readonly buscador = new BuscadorLibros(() => this.colocar());

  constructor(
    private lista: HTMLElement, // <ul> donde van las tarjetas
    private vacia: HTMLElement, // mensaje de bienvenida cuando no hay libros
    private acciones: AccionesBiblioteca,
  ) {}

  async mostrar(): Promise<void> {
    const [libros, ids] = await Promise.all([cargarBiblioteca(), archivosLocales()]);
    const locales = new Set(ids);
    this.urlsPortadas.forEach((url) => URL.revokeObjectURL(url));
    this.urlsPortadas = [];
    this.indicadores.clear();
    this.libros = libros;
    this.tarjetas = new Map(libros.map(x => [x.libro.libroId, this.tarjeta(x, !locales.has(x.libro.libroId))]));
    this.colocar();
    this.vacia.hidden = libros.length > 0;
  }

  private colocar() {
    const visibles = this.buscador.aplicar(this.libros);
    this.lista.replaceChildren(...visibles.map(x => this.tarjetas.get(x.libro.libroId)!));
    // Buscando o con otro orden, el primero ya no es «el que estás leyendo»: todas las fichas iguales.
    this.lista.toggleAttribute("data-plana", !this.buscador.deSiempre);
    document.getElementById("biblioteca-sin-resultados")!.hidden = visibles.length > 0 || !this.libros.length;
  }

  actualizarDescarga(id: string, estado: EstadoDescarga | "local") {
    this.indicadores.get(id)?.(estado);
  }

  private imagen(portada: Blob) {
    const img = document.createElement("img");
    const url = URL.createObjectURL(portada);
    this.urlsPortadas.push(url);
    img.src = url;
    img.alt = "";
    img.className = "portada";
    return img;
  }

  private tarjeta(datos: LibroConProgreso, remoto: boolean): HTMLElement {
    const { libro, progreso } = datos;
    const li = document.createElement("li");
    li.className = "libro";
    li.dataset.libroId = libro.libroId;
    li.dataset.estado = filtroDe(datos);
    // El color del libro queda disponible para el diseño como variable CSS (--color-libro).
    if (libro.color) li.style.setProperty("--color-libro", libro.color);

    // Toda la tarjeta es un botón que abre el libro.
    const abrir = document.createElement("button");
    abrir.className = "libro-abrir";
    abrir.addEventListener("click", () => this.acciones.abrir(libro.libroId));

    let portada: HTMLElement;
    if (libro.portada) {
      portada = this.imagen(libro.portada);
    } else {
      // Sin portada: un "lomo" con el título, para que cada libro se reconozca igual.
      portada = document.createElement("div");
      portada.className = "portada-vacia";
      portada.textContent = libro.titulo;
    }
    portada.classList.add("portada");

    const titulo = elemento("span", "libro-titulo", libro.titulo);
    const autor = elemento("span", "libro-autor", libro.autor);
    // La signatura, como en una biblioteca, sale de la huella del libro (ver ficha.ts).
    const sig = elemento("span", "libro-signatura", signatura(libro.libroId));
    const porcentaje = progreso?.porcentaje ?? 0;
    const barra = elemento("span", "libro-barra");
    const relleno = elemento("span", "libro-barra-relleno");
    relleno.style.width = `${porcentaje}%`;
    barra.append(relleno);
    // El lugar donde vas, no un porcentaje: registrar no es mostrar (revisión del 21-12).
    // La línea de avance se queda, sin número. Si un progreso viejo no guardó el capítulo, «Empezado».
    const avance = libro.terminadoEn ? "Terminado" : progreso ? progreso.capitulo || "Empezado" :
      datos.empezado ? "Empezado" : "Sin empezar";
    const estado = elemento("span", "libro-porcentaje", avance);
    if (remoto) {
      // No reconstruir toda la estantería en cada descarga: se perderían el
      // foco de las demás tarjetas.
      const actualizar = (fase: EstadoDescarga | "local") => {
        if (fase === "local") {
          this.indicadores.delete(libro.libroId);
          delete li.dataset.descarga;
          abrir.removeAttribute("aria-label");
          estado.textContent = avance;
          if (!libro.portada) void cargarLibro(libro.libroId).then(ficha => {
            if (ficha?.portada && li.isConnected) portada.replaceWith(this.imagen(ficha.portada));
          }).catch(error => console.warn("No se pudo mostrar la portada", error));
          return;
        }
        li.dataset.descarga = fase;
        const texto = fase === "descargando" ? "Descargando…" : fase === "error" ? "Error de descarga" : "Pendiente";
        estado.textContent = "↓ " + texto;
        abrir.setAttribute("aria-label", `Descargar y abrir «${libro.titulo}» desde Drive. ${texto}`);
      };
      this.indicadores.set(libro.libroId, actualizar);
      actualizar(this.acciones.estadoDescarga(libro.libroId) ?? "pendiente");
    }

    abrir.append(portada, titulo, autor, sig, barra, estado);

    // Lo demás del libro (sus datos, sus notas, terminarlo o quitarlo) está en su ficha.
    const info = elemento("button", "btn-info-libro");
    info.setAttribute("aria-label", `Ficha de «${libro.titulo}»`);
    info.title = "Ficha del libro";
    info.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.1"/></svg>';
    info.addEventListener("click", () => this.acciones.verFicha(libro.libroId));

    li.append(abrir, info);
    return li;
  }
}

function elemento(etiqueta: string, clase: string, texto?: string): HTMLElement {
  const el = document.createElement(etiqueta);
  el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}

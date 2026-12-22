// Pantalla de la biblioteca: las tarjetas de los libros, del último leído al más antiguo.
// Solo dibuja y avisa de lo que toca la persona; qué hacer (abrir, quitar) lo decide main.ts.
//
// El aspecto final (cuadrícula, colores, tipografía) lo define el trabajo de diseño
// (docs/diseno.md): aquí el marcado es semántico y con clases claras para poder vestirlo.
import { cargarBiblioteca } from "./biblioteca";
import { archivosLocales } from "./almacen-sync";
import { cargarLibro } from "./almacen";
import type { EstadoDescarga } from "./cola-descargas";
import type { LibroConProgreso } from "./core/biblioteca";
import { signatura } from "./ficha";

export interface AccionesBiblioteca {
  abrir(libroId: string): void;
  estadoDescarga(libroId: string): EstadoDescarga | undefined;
  quitar(libroId: string): Promise<void>;
}

export class PantallaBiblioteca {
  private urlsPortadas: string[] = []; // para liberar la memoria de las portadas al redibujar
  private indicadores = new Map<string, (estado: EstadoDescarga | "local") => void>();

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
    this.lista.replaceChildren(...libros.map(x => this.tarjeta(x, !locales.has(x.libro.libroId))));
    this.vacia.hidden = libros.length > 0;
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

  private tarjeta({ libro, progreso }: LibroConProgreso, remoto: boolean): HTMLElement {
    const li = document.createElement("li");
    li.className = "libro";
    li.dataset.libroId = libro.libroId;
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
    const avance = progreso ? progreso.capitulo || "Empezado" : "Sin empezar";
    const estado = elemento("span", "libro-porcentaje", avance);
    if (remoto) {
      // No reconstruir toda la estantería en cada descarga: se perderían el
      // foco y las confirmaciones de «Quitar» en las demás tarjetas.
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

    // Quitar pide confirmación en dos toques: el primero arma el botón, el segundo quita.
    const quitar = elemento("button", "libro-quitar", "Quitar") as HTMLButtonElement;
    quitar.setAttribute("aria-label", `Quitar «${libro.titulo}» de este dispositivo`);
    let armado: ReturnType<typeof setTimeout> | undefined;
    quitar.addEventListener("click", async () => {
      if (!armado) {
        quitar.textContent = "¿Quitar de este dispositivo? Tus notas se conservan";
        quitar.classList.add("armado");
        armado = setTimeout(() => {
          armado = undefined;
          quitar.textContent = "Quitar";
          quitar.classList.remove("armado");
        }, 4000);
        return;
      }
      clearTimeout(armado);
      await this.acciones.quitar(libro.libroId);
    });

    li.append(abrir, quitar);
    return li;
  }
}

function elemento(etiqueta: string, clase: string, texto?: string): HTMLElement {
  const el = document.createElement(etiqueta);
  el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}

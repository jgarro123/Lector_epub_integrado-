// Lo escrito a mano dentro de una ventana de notas: la hoja, si ya tiene tinta, y el lápiz que la
// abre en Las notas. La misma pieza sirve para el pasaje, el capítulo y el cuaderno.
import { esCuadro, type EnlaceEscrito, type PaginaEscrita } from "./core/escritas";
import type { Nota } from "./core/notas";
import type { Escritas } from "./escritas";

export class HojaEscrita {
  readonly caja = document.createElement("div");
  private hojas = document.createElement("div");
  private explicacion = document.createElement("p");
  private lapiz = document.createElement("button");
  private urls: string[] = [];
  private pintada = ""; // qué páginas se ven, para no parpadear si nada cambió

  /** `alSeguir` lleva al pasaje de un enlace de la hoja. `rotulo` dice adónde va el lápiz, si no es a la nota. */
  constructor(private escritas: Escritas, alEscribir: () => void, private alSeguir: (enlaceId: string) => void) {
    this.caja.className = "hoja-escrita";
    this.hojas.className = "paginas-escritas";
    this.explicacion.className = "explicacion-escrita";
    this.lapiz.className = "btn-lapiz";
    this.lapiz.onclick = alEscribir;
    // El lápiz va antes: una hoja llena ocupa toda la ventana y lo dejaría fuera de la vista.
    this.caja.append(this.lapiz, this.explicacion, this.hojas);
    this.mostrar(undefined);
  }

  /**
   * Sin nota todavía solo queda el lápiz. `rotulo` y `conTinta` son lo que dice en blanco y con algo
   * escrito; con un texto vacío no sale.
   */
  mostrar(nota: Nota | undefined, rotulo = "Escribir a mano", conTinta = "Seguir escribiendo a mano") {
    const paginas = nota ? this.escritas.paginas(nota) : [];
    const tinta = !!nota && this.escritas.conTinta(nota);
    this.lapiz.textContent = tinta ? conTinta : rotulo;
    this.lapiz.hidden = !this.escritas.puedeEscribir || !this.lapiz.textContent;
    // Con tinta pero sin imagen: falta copiarla de Las notas o descargarla de Drive.
    const copiadas = paginas.filter(p => p.marca);
    const aviso = (nota && this.escritas.aviso(nota)) || (tinta && !copiadas.length ? "Hay una hoja escrita a mano. Se verá aquí cuando termine de llegar." : "");
    this.explicacion.textContent = aviso;
    this.explicacion.hidden = !aviso;
    this.caja.toggleAttribute("data-tinta", tinta);
    this.caja.hidden = this.lapiz.hidden && !tinta;
    const clave = JSON.stringify(copiadas.map(({ paginaId, marca, enlaces }) => [paginaId, marca, enlaces]));
    if (clave === this.pintada) return;
    this.pintada = clave;
    void this.pintar(copiadas, clave);
  }

  private async pintar(paginas: PaginaEscrita[], clave: string) {
    const imagenes = await Promise.all(paginas.map(p => this.escritas.imagen(p.paginaId).catch(() => undefined)));
    if (clave !== this.pintada) return; // mientras se leía, se abrió otra nota
    this.soltar();
    this.hojas.replaceChildren(...imagenes.flatMap((imagen, i) => {
      if (!imagen) return [];
      const img = document.createElement("img");
      img.alt = paginas.length > 1 ? `Hoja escrita a mano, página ${i + 1} de ${paginas.length}` : "Hoja escrita a mano";
      img.src = URL.createObjectURL(imagen);
      this.urls.push(img.src);
      const hoja = document.createElement("div");
      hoja.className = "pagina-escrita";
      hoja.append(img, ...(paginas[i].enlaces ?? []).map(enlace => this.zona(enlace)));
      return [hoja];
    }));
  }

  // El enlace ya se ve dibujado en la imagen. Encima solo va lo que responde al toque.
  private zona({ enlaceId, izquierda, arriba, ancho, alto, forma }: EnlaceEscrito) {
    const zona = document.createElement("button");
    zona.className = "zona-enlace";
    zona.classList.toggle("cuadro", esCuadro({ forma }));
    zona.dataset.enlace = enlaceId;
    zona.setAttribute("aria-label", "Ir a ese pasaje del libro");
    Object.assign(zona.style, {
      left: izquierda * 100 + "%", top: arriba * 100 + "%", width: ancho * 100 + "%", height: alto * 100 + "%",
    });
    zona.onclick = () => this.alSeguir(enlaceId);
    return zona;
  }

  /** Libera las imágenes: cada una ocupa memoria mientras su dirección exista. */
  vaciar() {
    this.pintada = "";
    this.soltar();
    this.hojas.replaceChildren();
  }

  private soltar() {
    this.urls.forEach(url => URL.revokeObjectURL(url));
    this.urls = [];
  }
}

let reloj: ReturnType<typeof setTimeout> | undefined;
/** Explica unos segundos por qué el lápiz o la vuelta no llevaron a donde se esperaba. */
export function avisarEscritas(texto: string) {
  const aviso = document.getElementById("aviso-escritas")!;
  aviso.textContent = texto;
  aviso.hidden = false;
  clearTimeout(reloj);
  reloj = setTimeout(() => { aviso.hidden = true; }, 8000);
}

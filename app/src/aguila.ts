// El águila que se posa en la esquina de «Leyendo ahora». Llega volando, se queda un momento y se va;
// después solo queda su piedra. Se ve una vez cada vez que se entra a LIBROS, nunca al leer.
//
// Va en una capa encima de la pantalla y no dentro de la ficha: al volar sube más alto que la lista, y
// la lista recorta lo que se sale de ella. Por eso hay que decirle dónde está la ficha cuando se mueve.
// La capa no recibe toques: todo lo que tapa se puede seguir tocando.
import "./secuencia";

export class Aguila {
  private capa?: HTMLElement;
  private medidas = new ResizeObserver(() => this.colocar());

  /** `caja` es lo que se desplaza; dentro, `lista` tiene las fichas de los libros. */
  constructor(private caja: HTMLElement, private lista: HTMLElement) {
    caja.addEventListener("scroll", () => this.colocar(), { passive: true });
    window.addEventListener("resize", () => this.colocar());
    // Lo que haya encima de la ficha puede aparecer o crecer, y entonces la ficha baja.
    for (const parte of [caja, ...caja.children]) this.medidas.observe(parte);
    // Buscar u ordenar cambia cuál es la primera ficha sin que nada cambie de tamaño.
    new MutationObserver(() => this.colocar()).observe(lista, { childList: true, attributes: true });
  }

  /** Empieza el vuelo desde el principio. */
  volar() {
    this.quitar();
    this.capa = document.createElement("div");
    this.capa.id = "aguila";
    const secuencia = document.createElement("secuencia-png");
    secuencia.setAttribute("src", "/secuencias/aguila");
    secuencia.setAttribute("entera", "");
    this.capa.append(secuencia);
    document.body.append(this.capa);
    this.colocar();
  }

  /** Al quitarla se detiene y suelta sus imágenes. */
  quitar() {
    this.capa?.remove();
    this.capa = undefined;
  }

  /** La pone en la esquina de la primera ficha. Sin «Leyendo ahora» a la vista, espera sin moverse. */
  colocar() {
    if (!this.capa) return;
    const ficha = this.lista.hasAttribute("data-plana") ? null : this.lista.firstElementChild;
    const lugar = ficha?.getBoundingClientRect();
    // Con la ficha escondida detrás de la barra, el águila quedaría posada en el aire.
    const aLaVista = !!lugar?.width && lugar.top >= this.caja.getBoundingClientRect().top;
    this.capa.hidden = !aLaVista;
    if (aLaVista) this.capa.style.transform = `translate(${lugar.left}px, ${lugar.top}px)`;
  }
}

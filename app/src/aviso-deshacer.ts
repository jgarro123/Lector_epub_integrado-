// El aviso breve que aparece al borrar una nota: «Nota borrada · Deshacer».
// Solo recuerda cuál fue la última borrada. Quién la recupera y la vuelve a dibujar es PantallaNotas.
import type { Nota } from "./core/notas";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Tiempo para arrepentirse: da para leer el aviso y tocar, sin quedarse encima del texto. */
export const ESPERA_DESHACER_MS = 8000;

export function textoDeBorrado(nota: Nota): string {
  if (nota.tipo === "marcador") return "Marcador quitado";
  if (nota.tipo === "nota_libro") return "Entrada borrada";
  if (nota.tipo === "subrayado" && !nota.contenido.trim()) return "Subrayado borrado";
  return "Nota borrada";
}

export class AvisoDeshacer {
  private caja = $("aviso-deshacer");
  private boton = $<HTMLButtonElement>("btn-deshacer");
  private reloj?: ReturnType<typeof setTimeout>;
  private borrada?: Nota;

  constructor(deshacer: (nota: Nota) => void) {
    this.boton.onclick = () => {
      if (this.borrada) deshacer(this.borrada);
    };
    // Con el teclado se tarda más en llegar: mientras el foco está en el botón, el aviso espera.
    this.boton.addEventListener("focus", () => clearTimeout(this.reloj));
    this.boton.addEventListener("blur", () => this.contar());
  }

  /** La última nota borrada, mientras todavía se pueda recuperar con el aviso. */
  get nota() {
    return this.borrada;
  }

  mostrar(nota: Nota) {
    this.borrada = nota;
    this.caja.hidden = false;
    $("texto-deshacer").textContent = textoDeBorrado(nota);
    this.contar();
  }

  ocultar() {
    clearTimeout(this.reloj);
    this.borrada = undefined;
    this.caja.hidden = true;
  }

  private contar() {
    clearTimeout(this.reloj);
    if (!this.borrada || document.activeElement === this.boton) return;
    this.reloj = setTimeout(() => this.ocultar(), ESPERA_DESHACER_MS);
  }
}

// La posición cambia al girar, sin reconstruir el editor ni perder el foco.
import { posicionHojas } from "./core/navegacion";

let abierta: HTMLElement | undefined;
let alCerrar: (() => void) | undefined;
let alCambiar: (() => void) | undefined;

/** `alCambiarHoja` avisa al abrir, cerrar o recolocar una hoja, para acomodar la página. */
export function montarHojas(alCambiarHoja?: () => void) {
  alCambiar = alCambiarHoja;
  const ubicar = () => {
    document.body.dataset.hojas = posicionHojas(window.innerWidth, window.innerHeight);
    alCambiar?.();
  };
  ubicar();
  window.addEventListener("resize", ubicar);
}

export function abrirHoja(elemento: HTMLElement, alCerrarHoja?: () => void) {
  if (abierta === elemento) return;
  cerrarHoja();
  abierta = elemento;
  alCerrar = alCerrarHoja;
  elemento.hidden = false;
  alCambiar?.();
}

export function cerrarHoja() {
  if (abierta) abierta.hidden = true;
  abierta = undefined;
  const avisar = alCerrar;
  alCerrar = undefined;
  avisar?.();
  alCambiar?.();
}

export function hojaAbierta() {
  return abierta;
}

export function hayHojaAbierta() {
  return !!abierta;
}

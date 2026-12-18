// La posición cambia al girar, sin reconstruir el editor ni perder el foco.
import { posicionHojas } from "./core/navegacion";

let abierta: HTMLElement | undefined;

export function montarHojas() {
  const ubicar = () => {
    document.body.dataset.hojas = posicionHojas(window.innerWidth, window.innerHeight);
  };
  ubicar();
  window.addEventListener("resize", ubicar);
}

export function abrirHoja(elemento: HTMLElement) {
  if (abierta === elemento) return;
  cerrarHoja();
  abierta = elemento;
  elemento.hidden = false;
}

export function cerrarHoja() {
  if (abierta) abierta.hidden = true;
  abierta = undefined;
}

export function hayHojaAbierta() {
  return !!abierta;
}

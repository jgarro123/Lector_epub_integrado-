// Un panel no debe tapar lo que se está leyendo. Con el panel a un lado, la página se corre
// lo justo a la izquierda, como un papel sobre la mesa: no se vuelve a repartir el texto y
// al cerrar queda donde estaba. Con el teléfono girado, la nota se pone al otro lado del pasaje.
import { corrimiento } from "./core/navegacion";
import { hojaAbierta } from "./hojas";
import type { Lector } from "./lector";

export function acomodarPagina(zona: HTMLElement, lector: Lector, pasaje?: string) {
  const hoja = hojaAbierta();
  const lateral = document.body.dataset.hojas === "lateral";
  if (!hoja) {
    zona.style.transform = "";
    return;
  }
  const columna = lector.columna(pasaje);
  if (!columna) return;
  if (!lateral) {
    zona.style.transform = "";
    const centro = (columna.pasaje ?? columna.izquierda) - zona.clientWidth / 2;
    document.body.dataset.lado = centro < 0 ? "derecha" : "izquierda";
    return;
  }
  // La posición del panel no depende de la página, así que correrla no cambia esta cuenta.
  const x = corrimiento(columna, hoja.getBoundingClientRect().left);
  zona.style.transform = x ? `translateX(${-x}px)` : "";
}

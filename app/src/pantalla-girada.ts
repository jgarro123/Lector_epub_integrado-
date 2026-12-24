// La espina se lee a lo largo: con el teléfono de pie, la lámina se gira para aprovechar el lado largo.
// Lo comparten la espina de un libro y la historia, que usan la misma clase de estilos (.vista-espina).

/** Extiende la lámina por todo el diálogo. Devuelve su ancho ya girada y si es un teléfono. */
export function tenderLamina(dialogo: HTMLElement, lamina: HTMLElement) {
  const { clientWidth: w, clientHeight: h } = dialogo;
  const W = Math.max(w, h), tel = W < 900;
  dialogo.classList.toggle("vertical", h > w);
  dialogo.style.setProperty("--ancho", w + "px");
  lamina.classList.toggle("tel", tel);
  lamina.style.width = W + "px";
  lamina.style.height = Math.min(w, h) + "px";
  // Al abrirse, el navegador enfoca un botón cuando la lámina aún mide lo de la última vez. Si se
  // giró el teléfono entretanto, desplaza el diálogo para alcanzarlo y el dibujo quedaría fuera.
  dialogo.scrollTo(0, 0);
  return { W, tel };
}

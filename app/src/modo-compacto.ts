// Modo compacto: en pantallas bajas (el celular en horizontal), al leer se esconden la barra de
// arriba y el pie para que el libro ocupe toda la pantalla. Ver docs/diseno.md, «Pantallas bajas».
//
// Queda una pestañita de cartón («MI») arriba: al tocarla, las barras aparecen ENCIMA del libro
// (sin moverlo, para que no se vuelva a paginar) y se esconden solas al pasar de página o tras
// unos segundos sin tocarlas. Que el modo esté activo lo decide el CSS (@media max-height);
// aquí solo se maneja mostrar y esconder.

export const ALTO_COMPACTO = 540; // px: por debajo de esto, la pantalla es «baja»
const ESPERA_MS = 5000;

export function montarModoCompacto(): void {
  const body = document.body;
  const barra = document.getElementById("barra")!;
  const pie = document.getElementById("pie")!;
  const progreso = document.getElementById("progreso")!;

  const pestana = document.createElement("button");
  pestana.id = "btn-barras";
  pestana.className = "pestana-barras";
  pestana.textContent = "MI";
  pestana.setAttribute("aria-label", "Mostrar las barras");
  body.append(pestana);

  let temporizador: ReturnType<typeof setTimeout> | undefined;
  // Deja tiempo para elegir una nota incluso en horizontal, con las barras superpuestas.
  const menuNotas = document.getElementById("menu-notas")!;
  const hayHojaAbierta = () => !menuNotas.hidden || document.querySelector(".hoja:not([hidden])") !== null;

  const esconder = () => {
    clearTimeout(temporizador);
    body.classList.remove("barras-visibles");
  };
  const esperarYEsconder = () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => (hayHojaAbierta() ? esperarYEsconder() : esconder()), ESPERA_MS);
  };
  const mostrar = () => {
    body.classList.add("barras-visibles");
    esperarYEsconder();
  };

  // Si se gira el teléfono a mitad de una elección, el menú sigue anclado a su botón.
  const pantallaBaja = matchMedia(`(max-height: ${ALTO_COMPACTO}px)`);
  pantallaBaja.addEventListener("change", () => {
    if (pantallaBaja.matches && !menuNotas.hidden) mostrar();
  });
  pestana.addEventListener("click", () => (body.classList.contains("barras-visibles") ? esconder() : mostrar()));
  // Usar las barras cuenta como «las estoy mirando»: se reinicia la espera.
  for (const el of [barra, pie]) el.addEventListener("pointerdown", () => body.classList.contains("barras-visibles") && esperarYEsconder());
  // Al pasar de página (cambia el progreso), las barras se van: se lee sin estorbos.
  new MutationObserver(() => {
    if (menuNotas.hidden) esconder();
  }).observe(progreso, { childList: true, characterData: true, subtree: true });
}

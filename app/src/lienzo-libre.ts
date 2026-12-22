// Un lienzo que se mueve y se acerca como un mapa: un dedo lo arrastra (y sigue un poco por
// inercia), dos dedos lo acercan o alejan, y en el PC lo hacen el ratón y Ctrl + rueda.
//
// El desplazamiento sigue siendo el nativo (scrollLeft y scrollTop), pero lo movemos nosotros.
// Si lo moviera el navegador, un segundo dedo que llega tarde ya no podría empezar el pellizco.

interface Punto { x: number; y: number }

const UMBRAL_DEDO = 8, UMBRAL_RATON = 4; // píxeles antes de distinguir un arrastre de un toque
const FRENADO_MS = 325; // cuánto tarda en apagarse la inercia

export function lienzoLibre(vista: HTMLElement, girada: () => boolean,
  acercar: (factor: number, en: Punto) => void) {
  const dedos = new Map<number, Punto>();
  // El último dibujo que se aplicó del pellizco: los dos dedos en ese momento.
  let par: [Punto, Punto] | undefined;
  let movido = false;
  let inicio: Punto = { x: 0, y: 0 };
  // El navegador puede redondear el desplazamiento. Guardarlo aquí evita perder lo que va despacio.
  let sitio: Punto = { x: 0, y: 0 };
  let velocidad: Punto = { x: 0, y: 0 };
  let ultimo = 0;
  let inercia = 0, dibujo = 0;

  // Con la espina girada 90°, lo que en pantalla es bajar aquí es avanzar.
  const punto = (ev: PointerEvent | WheelEvent): Punto => {
    const r = vista.getBoundingClientRect();
    return girada() ? { x: ev.clientY - r.top, y: r.right - ev.clientX }
      : { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const mover = (dx: number, dy: number) => {
    sitio.x = Math.max(0, Math.min(vista.scrollWidth - vista.clientWidth, sitio.x - dx));
    sitio.y = Math.max(0, Math.min(vista.scrollHeight - vista.clientHeight, sitio.y - dy));
    vista.scrollLeft = sitio.x;
    vista.scrollTop = sitio.y;
  };
  const situar = () => { sitio = { x: vista.scrollLeft, y: vista.scrollTop }; };
  const frenar = () => {
    const iba = inercia !== 0;
    cancelAnimationFrame(inercia);
    inercia = 0;
    return iba;
  };

  const pellizcar = () => {
    dibujo = 0;
    if (!par || dedos.size < 2) return;
    const [a, b] = [...dedos.values()];
    const [c, d] = par;
    par = [a, b];
    situar();
    mover((a.x + b.x - c.x - d.x) / 2, (a.y + b.y - c.y - d.y) / 2);
    const antes = Math.max(24, Math.hypot(c.x - d.x, c.y - d.y));
    const ahora = Math.max(24, Math.hypot(a.x - b.x, a.y - b.y));
    acercar(ahora / antes, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  };

  vista.addEventListener("pointerdown", ev => {
    // La ficha desplegada tiene su propio desplazamiento y sus botones.
    if (ev.button !== 0 || dedos.size >= 2 || (ev.target as Element).closest(".desplegada")) return;
    // Tocar para detener la inercia no abre lo que quede debajo del dedo.
    const iba = frenar();
    if (!dedos.size) movido = iba;
    dedos.set(ev.pointerId, punto(ev));
    if (dedos.size === 1) {
      inicio = punto(ev);
      velocidad = { x: 0, y: 0 };
      situar();
      return;
    }
    movido = true;
    par = [...dedos.values()] as [Punto, Punto];
    // Al acercar se redibuja lo que está bajo los dedos: el lienzo se queda con el gesto.
    for (const id of dedos.keys()) vista.setPointerCapture(id);
    vista.classList.add("arrastrando", "pellizcando");
  });

  vista.addEventListener("pointermove", ev => {
    const antes = dedos.get(ev.pointerId);
    if (!antes) return;
    const ahora = punto(ev);
    if (dedos.size === 2) {
      dedos.set(ev.pointerId, ahora);
      dibujo ||= requestAnimationFrame(pellizcar);
      return;
    }
    if (!movido || !vista.classList.contains("arrastrando")) {
      const umbral = ev.pointerType === "mouse" ? UMBRAL_RATON : UMBRAL_DEDO;
      if (Math.hypot(ahora.x - inicio.x, ahora.y - inicio.y) < umbral) return;
      movido = true;
      vista.setPointerCapture(ev.pointerId);
      vista.classList.add("arrastrando");
      dedos.set(ev.pointerId, ahora);
      ultimo = ev.timeStamp;
      return;
    }
    const dx = ahora.x - antes.x, dy = ahora.y - antes.y;
    const ms = Math.max(1, ev.timeStamp - ultimo);
    ultimo = ev.timeStamp;
    velocidad = { x: velocidad.x * 0.6 + (dx / ms) * 0.4, y: velocidad.y * 0.6 + (dy / ms) * 0.4 };
    dedos.set(ev.pointerId, ahora);
    mover(dx, dy);
  });

  const soltar = (ev: PointerEvent) => {
    if (!dedos.has(ev.pointerId)) return;
    if (dibujo) { cancelAnimationFrame(dibujo); pellizcar(); }
    dedos.delete(ev.pointerId);
    par = undefined;
    vista.classList.remove("pellizcando");
    situar();
    if (dedos.size) { // queda un dedo: sigue arrastrando desde donde está
      velocidad = { x: 0, y: 0 };
      return;
    }
    vista.classList.remove("arrastrando");
    const quieto = ev.timeStamp - ultimo > 60 || Math.hypot(velocidad.x, velocidad.y) < 0.1;
    if (ev.type !== "pointerup" || ev.pointerType === "mouse" || !movido || quieto ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t = performance.now();
    const seguir = (ahora: number) => {
      const ms = Math.max(0, ahora - t);
      t = ahora;
      mover(velocidad.x * ms, velocidad.y * ms);
      const freno = Math.exp(-ms / FRENADO_MS);
      velocidad = { x: velocidad.x * freno, y: velocidad.y * freno };
      inercia = vista.isConnected && Math.hypot(velocidad.x, velocidad.y) > 0.02 ? requestAnimationFrame(seguir) : 0;
    };
    inercia = requestAnimationFrame(seguir);
  };
  vista.addEventListener("pointerup", soltar);
  vista.addEventListener("pointercancel", soltar);

  // Un clic del teclado (detail 0) no viene de ningún arrastre.
  vista.addEventListener("click", ev => { if (movido && ev.detail) ev.stopPropagation(); });

  vista.addEventListener("wheel", ev => {
    frenar();
    if (ev.ctrlKey || ev.metaKey) { // también es lo que envía el pellizco de un panel táctil
      ev.preventDefault();
      acercar(Math.exp(-Math.max(-24, Math.min(24, ev.deltaY)) * 0.01), punto(ev));
    } else if (!ev.deltaX && !ev.shiftKey && vista.scrollHeight <= vista.clientHeight) {
      // Si solo se puede ir a lo largo, la rueda normal recorre la espina.
      ev.preventDefault();
      vista.scrollLeft += ev.deltaY;
    }
  }, { passive: false });
}

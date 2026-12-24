// Lo primero que se ve al abrir la app: un libro que se abre y suelta sus mariposas (unos 4 segundos).
// Es una capa encima de todo. Debajo, el último libro o la biblioteca ya se están abriendo, así que
// casi no hace esperar, y un toque o una tecla la quita.
//
// Está escrita en index.html y no se crea aquí: si no, se vería un instante la app antes que ella.
import "./secuencia";

const CLAVE = "mi-lector.entrada"; // "no" la apaga. Así lo hacen las pruebas, para no esperarla en cada una
const DESVANECER = 350; // milisegundos, igual que en styles.css
const LIMITE = 6000; // pase lo que pase, no se queda delante

export interface Entrada {
  /** Se cumple cuando ya no está. */
  readonly fin: Promise<void>;
  /** `enseguida`: se vuelve de otra app a algo concreto, y no hay nada que presentar. */
  quitar(enseguida?: boolean): void;
}

export function montarEntrada(): Entrada {
  const capa = document.getElementById("entrada");
  let avisar!: () => void;
  const fin = new Promise<void>(r => { avisar = r; });
  let yendose = false;
  const quitar = (enseguida = false) => {
    if (yendose && !enseguida) return;
    yendose = true;
    clearTimeout(limite);
    document.removeEventListener("keydown", alTocar, true);
    capa?.classList.add("yendose");
    const soltar = () => { capa?.remove(); avisar(); };
    if (enseguida) soltar();
    else setTimeout(soltar, DESVANECER);
  };
  const alTocar = () => quitar();
  const limite = setTimeout(alTocar, LIMITE);
  document.addEventListener("keydown", alTocar, true);
  capa?.addEventListener("pointerdown", alTocar);
  // Avisa también si faltan las imágenes: entonces se quita sin más.
  capa?.querySelector("secuencia-png")?.addEventListener("terminada", alTocar);

  if (!capa || localStorage.getItem(CLAVE) === "no" || matchMedia("(prefers-reduced-motion: reduce)").matches) quitar(true);
  return { fin, quitar };
}

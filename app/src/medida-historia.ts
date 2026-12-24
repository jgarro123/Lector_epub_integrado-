// Cuánto tarda la historia en dibujarse, para poder mirarlo en la tablet de verdad. No aparece en la app:
// se lee tocando cinco veces seguidas el título «Tu historia lectora», o en localStorage. Se queda en este
// dispositivo, solo habla de la app y nunca de lo que se lee.

const CLAVE = "mi-lector.medida-historia";
const TOQUES = 5, ENTRE_TOQUES_MS = 600, SE_VE_MS = 12_000;
const MAXIMO = 600; // los últimos pasos; suficiente para varios gestos
const PAUSA_MS = 250; // con más tiempo entre dos dibujos, ya no es el mismo gesto

const redondo = (n: number) => Math.round(n * 10) / 10;
/** El valor que no superan esa parte de los pasos. */
export function percentil(valores: readonly number[], parte: number) {
  if (!valores.length) return 0;
  const orden = [...valores].sort((a, b) => a - b);
  return redondo(orden[Math.min(orden.length - 1, Math.floor(orden.length * parte))]);
}

export class MedidaHistoria {
  private inicio = 0;
  private entrada = 0;
  private trabajo: number[] = []; // lo que tarda cada dibujo
  private ritmo: number[] = []; // lo que pasa entre un dibujo y el siguiente dentro de un gesto
  private ultimo = 0;
  private toques = 0;
  private ultimoToque = 0;

  empezar() {
    this.inicio = performance.now();
    this.trabajo = [];
    this.ritmo = [];
    this.ultimo = 0;
  }

  lista() {
    this.entrada = redondo(performance.now() - this.inicio);
  }

  paso(ms: number) {
    const ahora = performance.now(), desde = ahora - this.ultimo;
    if (this.ultimo && desde < PAUSA_MS) anotar(this.ritmo, desde);
    this.ultimo = ahora;
    anotar(this.trabajo, ms);
  }

  resumen() {
    return {
      entradaMs: this.entrada, pasos: this.trabajo.length,
      dibujoMs: [percentil(this.trabajo, 0.5), percentil(this.trabajo, 0.95)],
      entreDibujosMs: [percentil(this.ritmo, 0.5), percentil(this.ritmo, 0.95)],
      pantalla: `${innerWidth}×${innerHeight}`, cuando: new Date().toISOString(),
    };
  }

  guardar() {
    try {
      if (this.trabajo.length > 5) localStorage.setItem(CLAVE, JSON.stringify(this.resumen()));
    } catch { /* sin sitio donde guardarla, no pasa nada */ }
  }

  alTocarTitulo(titulo: HTMLElement) {
    const ahora = performance.now();
    this.toques = ahora - this.ultimoToque < ENTRE_TOQUES_MS ? this.toques + 1 : 1;
    this.ultimoToque = ahora;
    if (this.toques < TOQUES || titulo.dataset.medida) return;
    const { entradaMs, pasos, dibujoMs, entreDibujosMs, pantalla } = this.resumen(), texto = titulo.textContent;
    titulo.dataset.medida = "";
    titulo.textContent = `Entrar ${entradaMs} ms · dibujar ${dibujoMs.join(" / ")} ms · entre dibujos ${entreDibujosMs.join(" / ")} ms · ${pasos} pasos · ${pantalla}`;
    setTimeout(() => {
      titulo.textContent = texto;
      delete titulo.dataset.medida;
    }, SE_VE_MS);
  }
}

function anotar(lista: number[], valor: number) {
  lista.push(valor);
  if (lista.length > MAXIMO) lista.shift();
}

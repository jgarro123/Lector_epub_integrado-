// La rueda del ratón pasa páginas de una en una. Un panel táctil sigue enviando movimiento
// por inercia después de levantar los dedos: esa cola no debe pasar más páginas.
const RECORRIDO = 40; // píxeles acumulados que cuentan como una intención clara
const PAUSA_MS = 250; // mínimo entre dos páginas
const SILENCIO_MS = 120; // sin avisos durante este rato, el gesto anterior terminó

export class RuedaPagina {
  private suma = 0;
  private ultimo = -Infinity;
  private paso = -Infinity;
  private fuerza = 0;
  private inercia = false;

  /** Devuelve 1 (siguiente), -1 (anterior) o 0 si todavía no toca pasar página. */
  mover(delta: number, ahora: number): -1 | 0 | 1 {
    const nuevoGesto = ahora - this.ultimo > SILENCIO_MS;
    // La inercia siempre va a menos. Un impulso claramente mayor es otro gesto de la persona.
    const impulso = Math.abs(delta) > this.fuerza * 1.5 + 10;
    this.ultimo = ahora;
    this.fuerza = Math.abs(delta);
    if (nuevoGesto || impulso) this.inercia = false;
    if (nuevoGesto || Math.sign(delta) !== Math.sign(this.suma)) this.suma = 0;
    if (this.inercia || ahora - this.paso < PAUSA_MS) return 0;
    this.suma += delta;
    if (Math.abs(this.suma) < RECORRIDO) return 0;
    const sentido = this.suma > 0 ? 1 : -1;
    this.suma = 0;
    this.paso = ahora;
    this.inercia = true;
    return sentido;
  }
}

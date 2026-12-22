// El camino de vuelta de los saltos: una nota, un resultado de la lupa, un capítulo del
// índice o un enlace del libro. «Saltar no es leer», pero después de pasar una página en el
// destino sí se está leyendo allí. Entonces «Volver» deja de flotar sobre el texto y espera
// junto a las barras, porque una sola página no puede costar el sitio donde se iba.

/** Una página donde se estaba leyendo antes de saltar. */
export interface Partida {
  cfi: string; // comienzo de la página
  pagina?: string; // la página completa: su final es el límite de lo leído
  fraccion: number;
  capitulo?: string;
}

/** «flotante»: recién saltado. «guardado»: ya se leyó allí. null: no hay a dónde volver. */
export type EstadoSalto = "flotante" | "guardado" | null;

export class Saltos {
  private camino: Partida[] = [];
  private consultando = false;

  /** Varias consultas seguidas comparten la primera partida: solo se recuerda dónde se leía. */
  saltar(desde: Partida) {
    if (!this.consultando) this.camino.push(desde);
    this.consultando = true;
  }

  /** La persona pasó una página: donde está ahora también se está leyendo. */
  leer() {
    this.consultando = false;
  }

  /** Retira la última partida. Devuelve si se había leído en el lugar que se deja. */
  volver() {
    const seLeyo = !this.consultando;
    this.camino.pop();
    this.consultando = false;
    return seLeyo;
  }

  olvidar() {
    this.camino = [];
    this.consultando = false;
  }

  get ultima(): Partida | undefined {
    return this.camino[this.camino.length - 1];
  }

  /** El sitio de lectura más antiguo. Es el límite de la lupa para no destapar nada. */
  get primera(): Partida | undefined {
    return this.camino[0];
  }

  get estado(): EstadoSalto {
    if (!this.camino.length) return null;
    return this.consultando ? "flotante" : "guardado";
  }
}

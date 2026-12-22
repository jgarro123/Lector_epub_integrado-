// Medidas del prototipo A, §7 ter. Las distancias están en píxeles salvo el
// pesos (coste por píxel): apartar una ficha y, mucho más, acostar su línea. El aire
// junto a la espina deja ver cómo se abren las líneas.
export const PERFIL = {
  peso: 0.15, inclinar: 1.4, amarre: 16, escala: 1.15,
  telefono: { ancho: 172, separacion: 8, paso: 4, aire: 28, inicio: 160, corte: 130 },
  grande: { ancho: 218, separacion: 10, paso: 5, aire: 44, inicio: 220, corte: 170 },
} as const;

// El separador se pinta aparte para no confundirlo con los puntos del pasaje.
export function comienzoYFinal(texto: string, limite: number) {
  const limpio = texto.trim().replace(/\s+/g, " ");
  if (limpio.length <= limite) return [limpio];
  const inicio = limpio.slice(0, Math.floor(limite * 0.55) + 1);
  const final = limpio.slice(-Math.floor(limite * 0.42) - 1);
  const palabras = limpio.split(" ");
  if (palabras.length < 3) return [limpio];
  return [
    inicio.lastIndexOf(" ") > 0 ? inicio.slice(0, inicio.lastIndexOf(" ")) : palabras[0],
    final.includes(" ") ? final.slice(final.indexOf(" ") + 1) : palabras[palabras.length - 1],
  ];
}

export function romano(numero: number) {
  let texto = "";
  for (const [n, letra] of [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"],
    [5, "V"], [4, "IV"], [1, "I"]] as const) {
    while (numero >= n) { numero -= n; texto += letra; }
  }
  return texto;
}

interface Tramo { id: string; a: number; b: number }

export function repartirPistas(tramos: readonly Tramo[], paso: number) {
  const fin: number[] = [];
  const pistas = new Map<string, number>();
  for (const { id, a, b } of [...tramos].sort((u, v) => u.a - v.a)) {
    let k = fin.findIndex(f => f + 2 <= a);
    if (k < 0) k = fin.length;
    fin[k] = b;
    pistas.set(id, (k % 2 ? 1 : -1) * (6 + Math.floor(k / 2) * paso));
  }
  return { pistas, alto: Math.ceil(fin.length / 2) * paso + 10 };
}

interface Grupo { x: number; n: number; suma: number; primera: number }

/**
 * Una hilera de fichas del mismo ancho que se añaden en el orden del libro. Cada una quiere
 * quedar centrada en su pasaje. Las que chocan forman un grupo y se reparten a los dos lados,
 * de modo que sus líneas se abren a izquierda y derecha en vez de empujarse todas hacia el final.
 */
export class Hilera {
  private grupos: Grupo[] = [];
  private cuantas = 0;

  constructor(private ancho: number, private separacion: number, private min: number, private max: number) {}

  /** Cómo quedaría el último grupo con una ficha más, sin añadirla todavía. */
  private juntar(ideal: number) {
    const paso = this.ancho + this.separacion;
    // El promedio de lo que pide cada una es el sitio donde el grupo entero se aleja menos.
    const situar = (g: Grupo) => {
      g.x = Math.max(this.min, Math.min(this.max - this.ancho - (g.n - 1) * paso, g.suma / g.n));
      return g;
    };
    let actual = situar({ x: 0, n: 1, suma: ideal, primera: ideal });
    let quedan = this.grupos.length;
    while (quedan && this.grupos[quedan - 1].x + this.grupos[quedan - 1].n * paso > actual.x) {
      const g = this.grupos[--quedan];
      actual = situar({ x: 0, n: g.n + actual.n, suma: g.suma + actual.suma - actual.n * g.n * paso, primera: g.primera });
    }
    return { actual, quedan, x: actual.x + (actual.n - 1) * paso };
  }

  /**
   * Dónde caería la ficha y cuánto se alejaría de su pasaje la peor parada. Un grupo que topa con
   * el borde ya no puede abrirse a los dos lados y se iría todo hacia uno: ese sesgo también cuenta.
   */
  probar(ideal: number) {
    const cabe = (this.cuantas + 1) * (this.ancho + this.separacion) - this.separacion <= this.max - this.min;
    const { actual, x } = this.juntar(ideal);
    const sesgo = Math.abs(actual.x - actual.suma / actual.n);
    return { x, desvio: cabe ? Math.max(Math.abs(x - ideal), Math.abs(actual.x - actual.primera)) + sesgo : Infinity };
  }

  poner(ideal: number) {
    const { actual, quedan } = this.juntar(ideal);
    this.grupos.length = quedan;
    this.grupos.push(actual);
    this.cuantas++;
  }

  /** El borde izquierdo de cada ficha, en el orden en que se pusieron. */
  posiciones() {
    return this.grupos.flatMap(g => Array.from({ length: g.n }, (_, k) => g.x + k * (this.ancho + this.separacion)));
  }
}

const GRADO = Math.PI / 180;

/**
 * Inclina las espinas del libro entero. Cada una se recuesta hacia el lado donde tiene más aire,
 * y las que comparten lugar se abren en abanico a los dos lados de la línea.
 */
export function abanico(ranuras: readonly number[]) {
  const porRanura = new Map<number, number[]>();
  ranuras.forEach((r, i) => porRanura.set(r, [...(porRanura.get(r) ?? []), i]));
  const orden = [...porRanura.keys()].sort((a, b) => a - b);
  const espinas = ranuras.map(() => ({ lado: 1, angulo: 0, juntas: 1 }));
  orden.forEach((r, k) => {
    const antes = k ? r - orden[k - 1] : Infinity;
    const despues = k + 1 < orden.length ? orden[k + 1] - r : Infinity;
    // Con el mismo aire a ambos lados se alternan. Entre vecinas muy juntas, apenas se inclinan.
    const sentido = despues === antes ? (k % 2 ? 1 : -1) : despues > antes ? 1 : -1;
    const reposo = sentido * Math.min(22, 6 + 2 * Math.max(...[antes, despues].map(d => Math.min(d, 8))));
    const mitades: number[][] = [[], []];
    porRanura.get(r)!.forEach((i, j) => mitades[(k + j) % 2].push(i));
    mitades.forEach((mitad, m) => mitad.forEach((i, j) => {
      const abertura = Math.min(50, 9 * (mitad.length - 1));
      const giro = mitad.length > 1 ? -abertura + (2 * abertura * j) / (mitad.length - 1) : reposo;
      espinas[i] = { lado: m ? 1 : -1, angulo: giro * GRADO, juntas: mitad.length };
    }));
  });
  return espinas;
}

/** El punto del borde de la ficha más cercano al pasaje: la línea se inclina solo lo necesario. */
export function amarre(centro: number, x: number, ancho: number, margen: number) {
  return Math.max(x + margen, Math.min(x + ancho - margen, centro));
}

// Inicio y fin son fracciones dentro del capítulo. Solo un subrayado tiene fin.
export interface MedidaFicha { id: string; inicio: number; fin?: number; alto: number }

export function acomodarFichas(medidas: readonly MedidaFicha[], anchoVisible: number,
  altoVisible: number, telefono: boolean, altoNota = 0) {
  const { peso, inclinar, amarre: orilla, escala } = PERFIL;
  const { ancho: ficha, separacion, paso, aire, inicio: columna } = telefono ? PERFIL.telefono : PERFIL.grande;
  // Media ficha libre en cada punta: la primera y la última también caben centradas en su
  // pasaje. Sin ese sitio, la primera empujaría a todas las demás hacia la derecha.
  const inicio = columna + ficha / 2, final = ficha / 2 + 20;
  const media = medidas.reduce((s, m) => s + m.alto, 0) / Math.max(1, medidas.length) + separacion;
  const filas = Math.max(2, Math.floor((altoVisible / 2 - 60) / media));
  const util = Math.max(anchoVisible - inicio - final, Math.ceil(medidas.length / (2 * filas)) * (ficha + separacion) * escala);
  const ancho = inicio + util + final;
  const X = (f: number) => inicio + f * util;
  const tramos = medidas.flatMap(m => m.fin === undefined ? [] :
    [{ id: m.id, a: X(m.inicio), b: Math.max(X(m.inicio) + 3, X(m.fin)) }]);
  const reparto = repartirPistas(tramos, paso);
  // Reservamos la columna izquierda del título y la nota de capítulo. Una
  // ficha al principio del texto tampoco puede tapar esa nota.
  const orden = medidas.map(m => ({
    id: m.id, alto: m.alto, centro: X((m.inicio + (m.fin ?? m.inicio)) / 2),
  })).sort((a, b) => a.centro - b.centro);
  const suelo = reparto.alto + aire;
  type Puesta = (typeof orden)[number] & { x: number; y: number; arriba: boolean };
  type Fila = { hilera: Hilera; fichas: Puesta[] };
  const seTocan = (a: number, b: number) => a < b + ficha && b < a + ficha;
  // Lo ya ocupado bajo una ficha, contando desde la espina hacia fuera.
  const base = (x: number, vecinas: Puesta[]) =>
    vecinas.reduce((h, v) => seTocan(x, v.x) ? Math.max(h, v.y + v.alto) : h, suelo);
  const lados: Fila[][] = [[], []]; // arriba y abajo de la espina
  const nueva = (): Fila => ({ hilera: new Hilera(ficha, separacion, columna - 10, ancho - 10), fichas: [] });
  const colocadas = orden.map(m => {
    const ideal = m.centro - ficha / 2;
    let mejor = { x: ideal, y: 0, lado: 0, k: 0, coste: Infinity };
    lados.forEach((filas, lado) => {
      for (let k = 0; k <= filas.length; k++) {
        const { x, desvio } = (filas[k] ?? nueva()).hilera.probar(ideal);
        const y = base(x, filas.slice(0, k).flatMap(f => f.fichas.slice(-3))) + separacion;
        // Hasta casi media ficha, la línea sigue derecha. Más allá se acuesta: mejor otra hilera.
        const acostada = Math.max(0, desvio - ficha / 2 + orilla);
        const coste = y + peso * desvio + inclinar * acostada;
        if (coste < mejor.coste) mejor = { x, y, lado, k, coste };
      }
    });
    const fila = lados[mejor.lado][mejor.k] ??= nueva();
    const puesta: Puesta = { ...m, x: mejor.x, y: mejor.y, arriba: mejor.lado === 0 };
    fila.hilera.poner(ideal);
    fila.fichas.push(puesta);
    return puesta;
  });
  // Al llegar vecinas, los grupos se recentran. Con todas en su sitio definitivo, cada hilera
  // baja hacia la espina hasta apoyarse en lo que tiene debajo.
  const alturas = lados.map(filas => {
    const apoyadas: Puesta[] = [];
    for (const { hilera, fichas } of filas) {
      const xs = hilera.posiciones();
      fichas.forEach((f, i) => { f.x = xs[i]; });
      fichas.forEach(f => { f.y = base(f.x, apoyadas) + separacion; });
      apoyadas.push(...fichas);
    }
    return apoyadas.reduce((h, f) => Math.max(h, f.y + f.alto), suelo);
  });

  const eje = Math.max(alturas[0] + 70, altoVisible / 2);
  const alto = Math.max(altoVisible, eje + Math.max(altoNota, alturas[1]) + 50);
  return {
    ancho, alto, eje, inicio, util,
    tramos: tramos.map(t => ({ ...t, y: eje + reparto.pistas.get(t.id)! })),
    fichas: colocadas.map(f => ({
      ...f, top: f.arriba ? eje - f.y - f.alto : eje + f.y, origen: eje + (reparto.pistas.get(f.id) ?? 0),
    })),
  };
}

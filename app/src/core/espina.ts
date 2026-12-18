// Medidas del prototipo A, §7 ter. Las distancias están en píxeles salvo los
// desplazamientos (anchos de ficha) y el peso del desvío (coste por píxel).
export const PERFIL = {
  celda: 6, peso: 0.45, escala: 1.15,
  desplazamientos: [0, -0.5, 0.5, -1, 1, -1.5, 1.5, -2, 2, -3, 3],
  telefono: { ancho: 172, separacion: 8, paso: 4, inicio: 160, corte: 130 },
  grande: { ancho: 218, separacion: 10, paso: 5, inicio: 220, corte: 170 },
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

// Inicio y fin son fracciones dentro del capítulo. Solo un subrayado tiene fin.
export interface MedidaFicha { id: string; inicio: number; fin?: number; alto: number }

export function acomodarFichas(medidas: readonly MedidaFicha[], anchoVisible: number,
  altoVisible: number, telefono: boolean, altoNota = 0) {
  const { celda, peso, escala, desplazamientos } = PERFIL;
  const { ancho: ficha, separacion, paso, inicio } = telefono ? PERFIL.telefono : PERFIL.grande;
  const media = medidas.reduce((s, m) => s + m.alto, 0) / Math.max(1, medidas.length) + separacion;
  const filas = Math.max(2, Math.floor((altoVisible / 2 - 60) / media));
  const util = Math.max(anchoVisible - inicio - 60, Math.ceil(medidas.length / (2 * filas)) * (ficha + separacion) * escala);
  const ancho = inicio + util + 60;
  const X = (f: number) => inicio + f * util;
  const tramos = medidas.flatMap(m => m.fin === undefined ? [] :
    [{ id: m.id, a: X(m.inicio), b: Math.max(X(m.inicio) + 3, X(m.fin)) }]);
  const reparto = repartirPistas(tramos, paso);
  const perfil = () => Array<number>(Math.ceil(ancho / celda) + 1).fill(reparto.alto);
  const lados = { arriba: perfil(), abajo: perfil() };
  // Reservamos la columna izquierda del título y la nota de capítulo. Una
  // ficha al principio del texto tampoco puede tapar esa nota.
  const orden = medidas.map(m => ({
    id: m.id, alto: m.alto, centro: X((m.inicio + (m.fin ?? m.inicio)) / 2),
  })).sort((a, b) => a.centro - b.centro);
  const colocadas = orden.map(m => {
    const ideal = m.centro - ficha / 2;
    let mejor = { x: 0, y: 0, arriba: true, coste: Infinity };
    for (const d of desplazamientos) {
      const x = Math.min(ancho - ficha - 10, Math.max(inicio - 10, ideal + d * ficha));
      for (const arriba of [true, false]) {
        const alturas = arriba ? lados.arriba : lados.abajo;
        let base = 0;
        for (let i = Math.floor(x / celda); i <= Math.floor((x + ficha) / celda); i++) {
          base = Math.max(base, alturas[i]);
        }
        const y = base + separacion;
        const coste = y + peso * Math.abs(x - ideal);
        if (coste < mejor.coste) mejor = { x, y, arriba, coste };
      }
    }
    const alturas = mejor.arriba ? lados.arriba : lados.abajo;
    for (let i = Math.floor(mejor.x / celda); i <= Math.floor((mejor.x + ficha) / celda); i++) {
      alturas[i] = mejor.y + m.alto;
    }
    return { ...m, ...mejor };
  });

  const eje = Math.max(lados.arriba.reduce((a, b) => Math.max(a, b)) + 70, altoVisible / 2);
  const alto = Math.max(altoVisible, eje + Math.max(altoNota, lados.abajo.reduce((a, b) => Math.max(a, b))) + 50);
  return {
    ancho, alto, eje, inicio, util,
    tramos: tramos.map(t => ({ ...t, y: eje + reparto.pistas.get(t.id)! })),
    fichas: colocadas.map(f => ({
      ...f, top: f.arriba ? eje - f.y - f.alto : eje + f.y, origen: eje + (reparto.pistas.get(f.id) ?? 0),
    })),
  };
}

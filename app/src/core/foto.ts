// Las palabras leídas en una foto, puestas en el orden en que se leen. El lector de fotos entrega
// renglones sueltos, y en una página curvada algunos llegan partidos o mezclados con la página
// vecina. Aquí se agrupan por columna: seleccionar en una nunca toma palabras de otra.

/** Una palabra y su caja, en píxeles de la foto. */
export interface PalabraFoto { texto: string; x: number; y: number; ancho: number; alto: number }

/** Lo que devuelve el lector de fotos. */
export interface FotoLeida { ancho: number; alto: number; renglones: PalabraFoto[][] }

/** `sigue`: está partida con guion y termina en la palabra siguiente. */
export type PalabraOrdenada = PalabraFoto & { columna: number; sigue: boolean };

const centro = (p: PalabraFoto) => p.y + p.alto / 2;
const derecha = (p: PalabraFoto) => p.x + p.ancho;
const conLetras = (p: PalabraFoto) => /[\p{L}\p{N}]/u.test(p.texto);

const medio = (p: PalabraFoto) => p.x + p.ancho / 2;

/**
 * Altura del renglón a la altura de `x`: en una página curvada no es recto. Más allá de sus
 * palabras se prolonga con la inclinación de la columna.
 */
function alturaEn(renglon: PalabraFoto[], x: number, inclinacion: number) {
  const siguiente = renglon.findIndex(p => medio(p) >= x);
  const extremo = siguiente === 0 ? renglon[0] : siguiente < 0 ? renglon[renglon.length - 1] : undefined;
  if (extremo) return centro(extremo) + (x - medio(extremo)) * inclinacion;
  const a = renglon[siguiente - 1], b = renglon[siguiente];
  return centro(a) + (centro(b) - centro(a)) * ((x - medio(a)) / (medio(b) - medio(a) || 1));
}

function mediana(valores: number[]) {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[orden.length >> 1] ?? 0;
}

const desde = (r: PalabraFoto[]) => r[0].x;
const hasta = (r: PalabraFoto[]) => derecha(r[r.length - 1]);

export function ordenarPalabras({ renglones }: FotoLeida): PalabraOrdenada[] {
  const todas = renglones.flat().filter(conLetras);
  const alto = mediana(todas.map(p => p.alto));
  if (!alto) return [];

  // 1. Un hueco muy ancho dentro de un renglón es el espacio entre dos páginas o columnas.
  const trozos: PalabraFoto[][] = [];
  for (const renglon of renglones) {
    let actual: PalabraFoto[] | undefined;
    for (const p of [...renglon].sort((a, b) => a.x - b.x)) {
      if (!conLetras(p) && !actual) continue;
      const previa = actual?.[actual.length - 1];
      if (!actual || p.x - derecha(previa!) > alto * 2.5) trozos.push(actual = [p]);
      else actual.push(p);
    }
  }

  // 2. Columnas: los trozos anchos marcan dónde hay una; dos que se pisan a lo ancho son la misma.
  const columnas: { x0: number; x1: number; trozos: PalabraFoto[][] }[] = [];
  for (const trozo of [...trozos].sort((a, b) => (hasta(b) - desde(b)) - (hasta(a) - desde(a)))) {
    const x0 = desde(trozo), x1 = hasta(trozo);
    let mejor: (typeof columnas)[number] | undefined, pisa = 0;
    for (const c of columnas) {
      const comun = Math.min(x1, c.x1) - Math.max(x0, c.x0);
      if (comun > pisa) { pisa = comun; mejor = c; }
    }
    if (mejor && pisa > (x1 - x0) * 0.5) mejor.trozos.push(trozo);
    else columnas.push({ x0, x1, trozos: [trozo] });
  }
  columnas.sort((a, b) => a.x0 - b.x0);

  return columnas.flatMap((columna, c) => {
    // Los renglones largos dicen cuánto está inclinada la página.
    const inclinacion = mediana(columna.trozos.filter(t => hasta(t) - desde(t) > alto * 4).map(t => {
      const ultima = t[t.length - 1];
      return (centro(ultima) - centro(t[0])) / (medio(ultima) - medio(t[0]) || 1);
    }));
    // 3. Los trozos que siguen a la misma altura son un solo renglón partido.
    const filas: PalabraFoto[][] = [];
    for (const trozo of [...columna.trozos].sort((a, b) => desde(a) - desde(b))) {
      const fila = filas.find(f => desde(trozo) >= hasta(f) - alto / 2 &&
        Math.abs(alturaEn(f, medio(trozo[0]), inclinacion) - centro(trozo[0])) < alto * 0.6);
      if (fila) fila.push(...trozo); else filas.push([...trozo]);
    }
    // 4. De arriba abajo, comparando los renglones en el tramo que comparten.
    filas.sort((a, b) => {
      const x = (Math.max(desde(a), desde(b)) + Math.min(hasta(a), hasta(b))) / 2;
      return alturaEn(a, x, inclinacion) - alturaEn(b, x, inclinacion);
    });
    return filas.flatMap((fila, i) => fila.map((p, j): PalabraOrdenada => ({
      ...p, columna: c,
      sigue: j === fila.length - 1 && /\p{L}[-‐‑\u00ad¬—–]$/u.test(p.texto) &&
        /^\p{Ll}/u.test(filas[i + 1]?.[0].texto ?? ""),
    })));
  });
}

/** La palabra más cercana a un punto. Pesa más la altura: el dedo acierta mejor a lo ancho. */
export function palabraEn(palabras: readonly PalabraOrdenada[], x: number, y: number, columna?: number) {
  let mejor = -1, menor = Infinity;
  palabras.forEach((p, i) => {
    if (columna !== undefined && p.columna !== columna) return;
    const dx = Math.max(p.x - x, 0, x - derecha(p));
    const dy = Math.max(p.y - y, 0, y - p.y - p.alto);
    // Las cajas de una página curvada se pisan: desempata lo cerca que quede del centro.
    const distancia = dx + dy * 3 + Math.abs(centro(p) - y) * 0.5;
    if (distancia < menor) { menor = distancia; mejor = i; }
  });
  return mejor;
}

/** Las palabras entre dos, en cualquier orden. Una palabra partida con guion entra entera. */
export function tramoFoto(palabras: readonly PalabraOrdenada[], a: number, b: number): [number, number] {
  let inicio = Math.min(a, b), fin = Math.max(a, b);
  if (inicio > 0 && palabras[inicio - 1].sigue) inicio--;
  if (palabras[fin].sigue && fin + 1 < palabras.length) fin++;
  return [inicio, fin];
}

/** El texto de un tramo, con las palabras partidas ya unidas. */
export function textoFoto(palabras: readonly PalabraOrdenada[], [inicio, fin]: [number, number]) {
  let texto = "";
  for (let i = inicio; i <= fin; i++) {
    const { texto: t, sigue } = palabras[i];
    texto += sigue && i < fin ? t.slice(0, -1) : t + (i < fin ? " " : "");
  }
  return texto;
}

/** Cuántas palabras de verdad hay: los signos sueltos no cuentan. */
export const contarPalabras = (texto: string) => texto.split(/\s+/).filter(t => /[\p{L}\p{N}]/u.test(t)).length;

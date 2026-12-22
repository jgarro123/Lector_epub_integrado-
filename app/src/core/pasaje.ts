// Encontrar en el libro un pasaje leído en una foto. La lupa exige el texto idéntico y aquí no
// sirve: el lector de fotos confunde letras, parte palabras al final del renglón y pierde trozos
// en la curva del lomo.
//
// Se compara sin espacios, tildes, mayúsculas ni puntuación, en dos pasos:
//   1. Se recorre el libro una vez y se apuntan los sitios que comparten grupos de 4 letras.
//   2. En los mejores sitios se alinea letra a letra para medir el parecido y hallar los bordes,
//      que siempre caen entre dos palabras.

/** Un trozo de texto seguido del libro. `corta`: empieza un párrafo u otro bloque. */
export interface Trozo { texto: string; corta: boolean }

/** El texto de una sección, solo con letras y cifras, y dónde empieza cada palabra. */
export interface SeccionPreparada { letras: string; inicios: number[] }

export interface Hallazgo {
  seccion: number;
  desde: number; // posiciones dentro de `letras`
  hasta: number;
  parecido: number; // 1 es idéntico
}

const GRUPO = 4;
const TABLA = 1 << 16;
const CASILLA = 12; // letras por casilla al contar votos
const MUY_COMUN = 1500; // un grupo que sale más veces no orienta
const MINIMO = 0.7; // parecido desde el que un sitio cuenta como encontrado
const SEGURO = 0.8; // parecido desde el que se puede ir sin preguntar
const EMPATE = 0.12; // a esta distancia del mejor, otro sitio también podría ser
export const PALABRAS_SEGURAS = 5; // con menos nunca se elige solo
const LETRAS_MINIMAS = 8;

// Coste de cada diferencia al alinear. Que al libro le sobre un trozo seguido (palabras que la foto
// perdió en la curva) cuesta poco por letra; que a la foto le sobren letras cuesta algo más.
const SOBRA = 1.3;
const ABRIR_HUECO = 1;
const SEGUIR_HUECO = 0.3;

const conocidas = new Map<string, string>();

/** La letra tal como se compara: «Á» es «a» y «ﬁ» es «fi». Vacía si no es letra ni cifra. */
function simple(letra: string) {
  let s = conocidas.get(letra);
  if (s === undefined) {
    s = letra.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    conocidas.set(letra, s);
  }
  return s;
}

// Guiones blandos, marcas invisibles y tildes sueltas: van dentro de una palabra y no la parten.
const INVISIBLE = /[\p{Cf}\p{M}]/u;

/** Recorre las letras de los trozos. `alEncontrar` recibe también de dónde salió cada una. */
function recorrer(trozos: readonly Trozo[],
  alEncontrar: (letras: string, empieza: boolean, trozo: number, desde: number, hasta: number) => boolean | void) {
  let nueva = true;
  for (let t = 0; t < trozos.length; t++) {
    if (trozos[t].corta) nueva = true;
    let i = 0;
    for (const letra of trozos[t].texto) {
      const s = simple(letra);
      if (s) {
        if (alEncontrar(s, nueva, t, i, i + letra.length)) return;
        nueva = false;
      } else if (!INVISIBLE.test(letra)) nueva = true;
      i += letra.length;
    }
  }
}

export function prepararSeccion(trozos: readonly Trozo[]): SeccionPreparada {
  const partes: string[] = [];
  const inicios: number[] = [];
  let n = 0;
  recorrer(trozos, (s, empieza) => {
    if (empieza) inicios.push(n);
    partes.push(s);
    n += s.length;
  });
  return { letras: partes.join(""), inicios };
}

/** Las letras de un texto suelto, sin espacios ni signos. */
export const soloLetras = (texto: string) => prepararSeccion([{ texto, corta: true }]).letras;

/** De las letras comparadas al texto real: en qué trozo y en qué carácter empieza y termina. */
export function ubicar(trozos: readonly Trozo[], desde: number, hasta: number) {
  let n = 0;
  let inicio: { trozo: number; en: number } | undefined;
  let fin: { trozo: number; en: number } | undefined;
  recorrer(trozos, (s, _empieza, trozo, a, b) => {
    if (!inicio && n + s.length > desde) inicio = { trozo, en: a };
    n += s.length;
    if (n < hasta) return;
    fin = { trozo, en: b };
    return true;
  });
  return inicio && fin ? { inicio, fin } : undefined;
}

/** El primer elemento de la lista ordenada que es mayor o igual que `valor`. */
function primero(lista: readonly number[], valor: number) {
  let a = 0, b = lista.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (lista[m] < valor) a = m + 1; else b = m;
  }
  return a;
}

const grupo = (s: string, i: number) =>
  (((s.charCodeAt(i) * 33 + s.charCodeAt(i + 1)) * 33 + s.charCodeAt(i + 2)) * 33 + s.charCodeAt(i + 3)) & (TABLA - 1);

/** Los sitios que comparten más grupos de letras con la consulta, contando más los grupos raros. */
function proponer(seccion: SeccionPreparada, consulta: string, donde: Map<number, number[]>, veces: Uint32Array) {
  const { letras } = seccion;
  const n = consulta.length;
  const votos = new Float32Array(Math.ceil((letras.length + n) / CASILLA) + 2);
  for (let p = 0; p + GRUPO <= letras.length; p++) {
    const g = grupo(letras, p);
    if (!veces[g] || veces[g] > MUY_COMUN) continue;
    const peso = 1 / (1 + Math.sqrt(veces[g]));
    for (const i of donde.get(g)!) votos[Math.floor((p - i + n) / CASILLA)] += peso;
  }
  return votos;
}

interface Alineado { coste: number; desde: number; hasta: number }

/**
 * Alinea la consulta entera con una parte de la ventana y devuelve la parte que menos cuesta.
 * Solo puede empezar donde empieza una palabra y terminar donde termina otra.
 */
function alinear(consulta: string, { letras, inicios }: SeccionPreparada, a: number, b: number): Alineado | undefined {
  const n = consulta.length;
  // Por cada cantidad de letras ya leídas: el menor coste y dónde empezó. `h` es lo mismo con un
  // hueco abierto: el libro sigue y la foto no.
  let d = new Float64Array(n + 1).fill(Infinity), dIni = new Int32Array(n + 1);
  let d2 = new Float64Array(n + 1), d2Ini = new Int32Array(n + 1);
  const h = new Float64Array(n + 1).fill(Infinity), hIni = new Int32Array(n + 1);
  let palabra = primero(inicios, a);
  let mejor: Alineado | undefined;
  for (let j = a; j <= b; j++) {
    const corte = inicios[palabra] === j;
    if (corte) palabra++;
    // Final posible: justo antes de otra palabra o al terminar la sección. Con empate gana el más
    // largo, porque lo que sobra en la foto suele ser la última palabra mal leída.
    if (j > a && (corte || j === letras.length)) {
      const coste = Math.min(d[n], h[n]);
      if (!mejor || coste <= mejor.coste) {
        mejor = { coste, desde: d[n] <= h[n] ? dIni[n] : hIni[n], hasta: j };
      }
    }
    if (corte) {
      // Empezar aquí no cuesta nada; las primeras letras de la foto pueden sobrar.
      for (let i = 0; i <= n && i * SOBRA < d[i]; i++) { d[i] = i * SOBRA; dIni[i] = j; }
    }
    if (j === b) break;
    const letra = letras.charCodeAt(j);
    for (let i = 0; i <= n; i++) {
      const abrir = d[i] + ABRIR_HUECO, seguir = h[i] + SEGUIR_HUECO;
      if (abrir < seguir) { h[i] = abrir; hIni[i] = dIni[i]; }
      else h[i] = seguir;
      let coste = h[i], ini = hIni[i];
      if (i) {
        const igual = d[i - 1] + (consulta.charCodeAt(i - 1) === letra ? 0 : 1);
        if (igual <= coste) { coste = igual; ini = dIni[i - 1]; }
        const sobra = d2[i - 1] + SOBRA;
        if (sobra < coste) { coste = sobra; ini = d2Ini[i - 1]; }
      }
      d2[i] = coste;
      d2Ini[i] = ini;
    }
    [d, d2] = [d2, d];
    [dIni, d2Ini] = [d2Ini, dIni];
  }
  return mejor;
}

/** Busca el pasaje en todo el libro. Devuelve los sitios parecidos, el mejor primero. */
export function buscarPasaje(secciones: readonly SeccionPreparada[], texto: string): Hallazgo[] {
  const consulta = soloLetras(texto);
  const n = consulta.length;
  if (n < LETRAS_MINIMAS) return [];

  const donde = new Map<number, number[]>();
  for (let i = 0; i + GRUPO <= n; i++) {
    const g = grupo(consulta, i);
    const lista = donde.get(g);
    if (lista) lista.push(i); else donde.set(g, [i]);
  }
  const veces = new Uint32Array(TABLA);
  const esperada = new Uint8Array(TABLA);
  for (const g of donde.keys()) esperada[g] = 1;
  for (const { letras } of secciones) {
    for (let p = 0; p + GRUPO <= letras.length; p++) {
      const g = grupo(letras, p);
      if (esperada[g]) veces[g]++;
    }
  }

  // Los mejores sitios de todo el libro. Dos casillas vecinas son el mismo sitio.
  const cuantos = n < 150 ? 24 : 8;
  const sitios: { seccion: number; casilla: number; votos: number }[] = [];
  secciones.forEach((seccion, s) => {
    if (seccion.letras.length < GRUPO) return;
    const votos = proponer(seccion, consulta, donde, veces);
    for (let c = 0; c + 1 < votos.length; c++) {
      const v = votos[c] + votos[c + 1];
      if (!v || (sitios.length >= cuantos && v <= sitios[sitios.length - 1].votos)) continue;
      const vecino = sitios.findIndex(x => x.seccion === s && Math.abs(x.casilla - c) <= 2);
      if (vecino >= 0) {
        if (sitios[vecino].votos >= v) continue;
        sitios.splice(vecino, 1);
      }
      sitios.push({ seccion: s, casilla: c, votos: v });
      sitios.sort((x, y) => y.votos - x.votos);
      if (sitios.length > cuantos) sitios.pop();
    }
  });

  const margen = 40 + Math.round(n * 0.3);
  const hallazgos: Hallazgo[] = [];
  for (const { seccion, casilla } of sitios) {
    const s = secciones[seccion];
    const diagonal = casilla * CASILLA - n;
    const a = Math.max(0, diagonal - margen), b = Math.min(s.letras.length, diagonal + n + CASILLA * 2 + margen);
    const parte = alinear(consulta, s, a, b);
    if (!parte) continue;
    const parecido = 1 - parte.coste / n;
    if (parecido < MINIMO) continue;
    const repetido = hallazgos.findIndex(h => h.seccion === seccion && h.desde < parte.hasta && parte.desde < h.hasta);
    if (repetido >= 0) {
      if (hallazgos[repetido].parecido >= parecido) continue;
      hallazgos.splice(repetido, 1);
    }
    hallazgos.push({ seccion, desde: parte.desde, hasta: parte.hasta, parecido });
  }
  hallazgos.sort((x, y) => y.parecido - x.parecido);
  return hallazgos.filter(h => hallazgos[0].parecido - h.parecido <= EMPATE);
}

/** ¿Se puede ir directamente al pasaje, o hay que preguntar? */
export function esSeguro(hallazgos: readonly Pick<Hallazgo, "parecido">[], palabras: number) {
  return palabras >= PALABRAS_SEGURAS && hallazgos.length === 1 && hallazgos[0].parecido >= SEGURO;
}

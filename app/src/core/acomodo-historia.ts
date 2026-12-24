// Dónde va cada cosa en la espina de la historia: portadas, tramos y barras. Solo cuentas, sin pantalla.
//   acomodar()          las de toda la historia, cuando cambia el acercamiento o la pantalla;
//   situarCubiertas()   las portadas mirando desde un punto: lo único que se repite al arrastrar.
import { Hilera } from "./espina";
import type { Historia, Momento, Nivel, Punto, Temporada } from "./historia";

/** Una portada, o varias apiladas cuando no caben. Al acercar, el mazo se abre. */
export interface Cubierta { temporadas: Temporada[]; fila: number }

/**
 * El alto de una portada, de lejos y de cerca. Es un tope: acompañan a la espina y no crecen porque
 * haya sitio (Juan, 2026-12-24). El ancho es dos tercios del alto.
 */
export const ALTO_PORTADA = { grande: [72, 135], tel: [51, 72] } as const;
const FILAS = { grande: 4, tel: 2 }; // más ya sería un muro de portadas
export const DEDO = 48; // lo que se toca nunca es más estrecho, aunque el dibujo sí lo sea
const DIA_MAXIMO = { grande: 160, tel: 100 }; // píxeles por día al acercar del todo: se ve cerca de una semana

const entre = (min: number, v: number, max: number) => Math.max(min, Math.min(max, v));
/** Por dónde va `v` entre `a` y `b`, de 0 a 1, en pasos que se notan igual al acercar. */
const camino = (v: number, a: number, b: number) => entre(0, Math.log(v / a) / Math.log(b / a), 1);

/** Dónde empieza la espina y entre qué tamaños de día se puede acercar. */
export function medidas({ escala }: Pick<Historia, "escala">, ancho: number, tel: boolean) {
  const x0 = tel ? 174 : 270, cola = tel ? 56 : 84;
  // Unos pocos días no se estiran hasta el borde: lo que sobra es lo que está por leer.
  const lejos = Math.min((ancho - x0 - cola) / escala.total, tel ? 60 : 90);
  return { x0, cola, lejos, cerca: Math.max(lejos, tel ? DIA_MAXIMO.tel : DIA_MAXIMO.grande) };
}

export const nivelDe = (px: number): Nivel => px < 1.15 ? "ano" : px < 13 ? "mes" : "dia";

export type Plano = ReturnType<typeof acomodar>;

/** `px`: cuánto mide un día. `W` y `H`: la pantalla, ya girada si el teléfono está de pie. */
export function acomodar(h: Historia, px: number, W: number, H: number, tel: boolean) {
  const { x0, cola, lejos } = medidas(h, W, tel);
  const X = (t: Momento) => x0 + h.escala.sitio(t) * px;
  const xHoy = X(h.hoy), ancho = Math.max(W, xHoy + cola);
  const cercania = camino(px, 0.8, 20);

  // Las pistas suben desde la espina. Con muchas a la vez se juntan un poco.
  const pistas = Math.max(1, ...h.temporadas.map(t => t.pista + 1));
  const primera = tel ? 7 : 10, pasoPista = Math.min(tel ? 5 : 8, (tel ? 22 : 40) / pistas);
  const alPie = primera + pistas * pasoPista + (tel ? 9 : 16); // de la espina al pie de las portadas
  const largoBarra = Math.round(tel ? 27 - 4 * cercania : 44 - 10 * cercania);
  const alRotulo = largoBarra + (tel ? 12 : 16);
  // Al acercar aparecen arriba los botones, y las portadas no se meten debajo.
  const techo = (tel ? 8 : 14) + (px > lejos * 1.01 ? (tel ? 53 : 50) : 0);

  const [altoLejos, altoCerca] = ALTO_PORTADA[tel ? "tel" : "grande"];
  const alto = altoLejos + (altoCerca - altoLejos) * cercania;
  const debajo = alRotulo + 16;
  // Lo que cabría por encima si la espina bajara todo lo posible.
  const cubiertas = acomodarCubiertas(h.temporadas, { X, x0, ancho, W, tel, alto, sitio: H - techo - alPie - debajo, conTitulo: cercania > 0.7 });
  // El dibujo entero, de las portadas a los rótulos, queda en el medio de lo que está libre.
  const ocupa = cubiertas.usadas * (cubiertas.altoCelda + cubiertas.sep) - cubiertas.sep + alPie;
  const y0 = Math.round(techo + ocupa + Math.max(0, H - techo - ocupa - debajo) / 2);

  return {
    px, W, H, tel, x0, X, xHoy, ancho, y0, cubiertas, largoBarra,
    nivel: nivelDe(px), acercado: px > lejos * 1.01,
    yPista: (t: Temporada) => y0 - primera - t.pista * pasoPista,
    suelo: y0 - alPie, yRotulo: y0 + alRotulo,
    barras: acomodarBarras(h.puntos, X, px, x0, ancho, tel),
  };
}

// Una barra por nota, en su momento. Las del mismo rato se abren un poco. Si ni así caben, su tinta se
// junta: no crecen hacia arriba, porque no son una gráfica.
function acomodarBarras(puntos: readonly Punto[], X: (t: Momento) => number, px: number, x0: number, ancho: number, tel: boolean) {
  const paso = Math.max(tel ? 2.2 : 2.6, Math.min(tel ? 4.4 : 6.4, px * 1.2)), holgura = entre(1, px * 0.35, 60);
  const hilera = new Hilera(paso, 0, x0, ancho);
  const puestas = puntos.filter(p => {
    const ideal = X(p.t) - paso / 2;
    if (hilera.probar(ideal).desvio > holgura) return false;
    hilera.poner(ideal);
    return true;
  });
  return hilera.posiciones().map((x, i) => ({ punto: puestas[i], x: x + paso / 2 }));
}

interface Lugar {
  X: (t: Momento) => number; x0: number; ancho: number; W: number; tel: boolean;
  alto: number; sitio: number; conTitulo: boolean;
}

// De cerca, cada portada lleva su título al lado. Si así no caben todas, van solas. Si ni solas, se
// achican un poco, y las que aún chocan se apilan.
function acomodarCubiertas(temporadas: readonly Temporada[], { X, x0, ancho, W, tel, alto, sitio, conTitulo }: Lugar) {
  const sep = tel ? 4 : 9, mayor = Math.min(alto, sitio);
  const centro = (t: Temporada) => (X(t.desde) + X(t.hasta)) / 2;
  const orden = [...temporadas].sort((a, b) => centro(a) - centro(b));
  // Cuántas llegan a coincidir en el tiempo: al acercar del todo se verán a la vez.
  const juntas = Math.max(1, ...orden.map(t => orden.filter(o => o.desde <= t.desde && o.hasta > t.desde).length));

  const probar = (h: number, titulo: boolean, apilar: boolean) => {
    const w = Math.round(h * 2 / 3), celda = titulo ? w + (tel ? 84 : 112) : Math.max(DEDO, w);
    const altoCelda = Math.round(Math.max(DEDO, h));
    const cuantas = entre(1, Math.floor((sitio + sep) / (altoCelda + sep)), FILAS[tel ? "tel" : "grande"]);
    if (!apilar && juntas > cuantas * Math.max(1, Math.floor(W * 0.8 / (celda + sep)))) return;
    const filas = Array.from({ length: cuantas }, () => ({ hilera: new Hilera(celda, sep, x0 - celda / 3, ancho - 8), suyas: [] as Cubierta[] }));
    const todas: Cubierta[] = [];
    for (const t of orden) {
      const ideal = centro(t) - celda / 2;
      let mejor = -1, menor = Infinity;
      filas.forEach((f, k) => {
        const { desvio } = f.hilera.probar(ideal), coste = desvio + k * celda * 0.35;
        if (desvio <= celda * 1.15 && coste < menor) { menor = coste; mejor = k; }
      });
      if (mejor < 0) {
        if (!apilar) return;
        // Se suma al mazo de la vecina más cercana.
        const borde = ({ temporadas: ts }: Cubierta) => centro(ts[ts.length - 1]);
        const vecina = filas.flatMap(f => f.suyas.slice(-1)).reduce((a, b) => borde(b) > borde(a) ? b : a);
        vecina.temporadas.push(t);
        continue;
      }
      const cubierta: Cubierta = { temporadas: [t], fila: mejor };
      filas[mejor].hilera.poner(ideal);
      filas[mejor].suyas.push(cubierta);
      todas.push(cubierta);
    }
    const usadas = Math.max(1, ...todas.map(c => c.fila + 1));
    return { w, h: Math.round(h), celda, altoCelda, conTitulo: titulo, sep, usadas, todas };
  };
  // Por debajo del ancho del dedo, achicar el dibujo ya no hace sitio a los lados.
  const menor = Math.min(mayor, Math.max(mayor * 0.85, DEDO * 1.5));
  return (conTitulo ? probar(mayor, true, false) : undefined) ?? probar(mayor, false, false) ??
    probar((mayor + menor) / 2, false, false) ?? probar(menor, false, true)!;
}

/**
 * Dónde está cada portada con la pantalla en `izq`. Se queda a la vista mientras su lectura pase por la
 * pantalla: un libro largo te acompaña. `x` es el borde de lo que se toca; `medio`, el centro del dibujo;
 * `pie` y `yPie`, el punto de su tramo del que cuelga el hilo.
 */
export function situarCubiertas(pl: Plano, izq: number) {
  const { w, celda, altoCelda, conTitulo, sep, usadas, todas } = pl.cubiertas;
  const puestas: { cubierta: Cubierta; x: number; medio: number; top: number; pie: number; yPie: number }[] = [];
  for (let k = 0; k < usadas; k++) {
    const suyas = todas.filter(c => c.fila === k).map(cubierta => {
      const a = pl.X(cubierta.temporadas[0].desde), b = Math.max(a, ...cubierta.temporadas.map(t => pl.X(t.hasta)));
      // El medio de la parte que se ve. Con una portada de margen, entran y salen por el borde sin saltos.
      const ideal = (entre(a, izq - celda, b) + entre(a, izq + pl.W + celda, b)) / 2;
      return { cubierta, a, b, ideal };
    }).sort((p, q) => p.ideal - q.ideal);
    const hilera = new Hilera(celda, sep, pl.x0 - celda / 3, pl.ancho - 8);
    for (const s of suyas) hilera.poner(s.ideal - celda / 2);
    hilera.posiciones().forEach((x, i) => {
      const { cubierta, a, b } = suyas[i], medio = x + (conTitulo ? w : celda) / 2;
      puestas.push({
        cubierta, x, medio, top: pl.suelo - altoCelda - k * (altoCelda + sep),
        pie: entre(a, medio, b), yPie: pl.yPista(cubierta.temporadas[0]),
      });
    });
  }
  return puestas;
}

/** Qué parte de la miniatura de toda la historia se está viendo: dónde empieza y cuánto mide. */
export function marcoDeMiniatura({ escala }: Pick<Historia, "escala">, w: number, [a, b]: readonly [Momento, Momento]) {
  const X = (t: Momento) => escala.sitio(t) / escala.total * w;
  const x = Math.min(w - 4.5, Math.max(0.5, X(a) - 1));
  return { x, ancho: Math.min(w - x - 0.5, Math.max(4, X(b) - x + 1)) };
}

// Dónde va cada cosa y cómo se pinta. Dos pasos separados a propósito:
//   acomodar()  hace las cuentas de toda la historia, solo cuando cambia el acercamiento;
//   pintar…()   escribe el marcado de lo que cae en la ventana visible, y nada más.
// Reutiliza las piezas de la espina de un libro: Hilera, romper en carriles, símbolos y fichas.
import { amarre, comienzoYFinal, Hilera } from "../../../app/src/core/espina";
import { sinMarkdown } from "../../../app/src/core/mapa";
import { esc } from "../../../app/src/pez";
import { nombreDeMano, simbolo } from "../../../app/src/simbolos-espina";
import { colorDeTrazo } from "../../../app/src/tema-libro";
import {
  diaCorto, diaEntero, esEnero, esPrimeroDeMes, mismoAno, mismoMes, nombrar, pasoAlgo, periodosEntre, rotuloDeAno, rotuloDeDia, rotuloDeMes,
  type Historia, type Nivel, type Punto, type Tramo,
} from "./tiempo";

const COLOR = "#edc74b";
export const PX_DIA_MAXIMO = { tel: 2200, grande: 3600 }; // una tarde llena la pantalla

/** Una portada, o varias apiladas cuando no caben. Al acercar, el mazo se abre. */
export interface Cubierta { tramos: Tramo[]; fila: number }

export type Plano = ReturnType<typeof acomodar>;

export function medidas(h: Historia, W: number, tel: boolean) {
  const x0 = tel ? 174 : 270, cola = tel ? 56 : 84;
  // Con unos pocos días no se estiran: lo que falta hasta el borde es lo que está por leer.
  const lejos = Math.min((W - x0 - cola) / h.escala.total, tel ? 60 : 90);
  return { x0, cola, lejos, cerca: Math.max(lejos, tel ? PX_DIA_MAXIMO.tel : PX_DIA_MAXIMO.grande) };
}

export const nivelDe = (px: number): Nivel => px < 1.15 ? "ano" : px < 13 ? "mes" : "dia";

/** `px`: cuánto mide un día. */
export function acomodar(h: Historia, px: number, W: number, H: number, tel: boolean) {
  const { x0, cola, lejos } = medidas(h, W, tel);
  const X = (t: number) => x0 + h.escala.u(t) * px;
  const xHoy = X(h.hoy);
  const ancho = Math.max(W, xHoy + cola);
  const nivel = nivelDe(px);
  const cerca = Math.max(0, Math.min(1, Math.log(px / 6) / Math.log(60 / 6)));
  const baja = Math.max(0, Math.min(1, Math.log(px / 0.8) / Math.log(20 / 0.8)));
  // Mandan la espina y las notas. Las portadas caben en una franja: de lejos, varias filas pequeñas; de cerca,
  // una sola. La espina sube al acercar y deja más de media pantalla a lo escrito.
  const y0 = Math.round(tel ? Math.max(H * (0.62 - 0.15 * baja), 100 + 64 * baja) : Math.max(H * (0.6 - 0.21 * baja), 170 + 120 * baja));
  const acercado = px > lejos * 1.01;

  // ——— Arriba, los libros ———
  // Las pistas suben desde la espina. Con muchas a la vez se juntan un poco.
  const pistas = Math.max(1, ...h.tramos.map(t => t.pista + 1));
  const pasoPista = Math.min(tel ? 5 : 8, (tel ? 22 : 40) / pistas);
  const yPista = (t: Tramo) => y0 - (tel ? 7 : 10) - t.pista * pasoPista;
  const suelo = y0 - (tel ? 7 : 10) - pistas * pasoPista - (tel ? 9 : 16); // donde se apoyan las portadas
  const techo = tel ? 8 : 14;
  const cubiertas = acomodarCubiertas(h.tramos, X, suelo - techo - (acercado ? (tel ? 53 : 50) : 0), x0, ancho, W, tel, baja);

  // ——— Abajo, lo que escribiste ———
  const largoBarra = Math.round(tel ? 27 - 4 * baja : 44 - 10 * baja), celda = tel ? 26 : 32, ladoMano = tel ? 13 : 16;
  const rotulo = largoBarra + ladoMano + (tel ? 4 : 6);
  const inicioFichas = largoBarra + (tel ? 35 : 50);

  // Una barra por nota. Las del mismo rato se abren un poco; si ni así caben, su tinta se junta.
  const xs = h.puntos.map(p => X(p.t));
  const paso = Math.max(tel ? 2.2 : 2.6, Math.min(tel ? 4.4 : 6.4, px * 1.2)), holgura = Math.max(1, Math.min(px * 0.35, 160));
  const barras: { p: Punto; x: number }[] = [];
  let hilera = new Hilera(paso, 0, x0, ancho);
  h.puntos.forEach((p, i) => {
    const prueba = hilera.probar(xs[i] - paso / 2);
    if (prueba.desvio > holgura) return;
    hilera.poner(xs[i] - paso / 2);
    barras.push({ p, x: 0 });
  });
  hilera.posiciones().forEach((x, i) => { barras[i].x = x + paso / 2; });
  const xBarra = new Map(barras.map(b => [b.p, b.x]));
  const sitio = (p: Punto, i: number) => xBarra.get(p) ?? xs[i];

  // Los símbolos de lo escrito a mano aparecen cuando caben: lejos, solo hay barras.
  const simbolos: { p: Punto; x: number; xBarra: number }[] = [];
  if (px >= 1.15 || h.puntos.length * celda < W * 2) {
    hilera = new Hilera(celda, 0, x0 - celda / 2, ancho);
    h.puntos.forEach((p, i) => {
      if (!p.aMano || hilera.probar(sitio(p, i) - celda / 2).desvio > celda * 1.05) return;
      hilera.poner(sitio(p, i) - celda / 2);
      simbolos.push({ p, x: 0, xBarra: sitio(p, i) });
    });
    hilera.posiciones().forEach((x, i) => { simbolos[i].x = x; });
  }

  // Las fichas: de unas palabras a la cita con la letra a mano, según lo cerca que se esté.
  const pieMas = tel ? 24 : 36; // la franja de «más notas»
  const alto = H - y0 - inicioFichas - (tel ? 4 : 6) - pieMas * Math.min(1, cerca * 2), entre = tel ? 6 : 10, sep = tel ? 5 : 8;
  const crecer = (de: number, a: number) => Math.round(de + (a - de) * cerca);
  const deseado = Math.min(alto, crecer(tel ? 34 : 46, tel ? 92 : 94));
  const carriles = Math.max(1, Math.min(px > 2 ? 3 : 2, Math.floor((alto + entre) / (deseado + entre))));
  const ch = Math.round(Math.min(deseado * 1.2, (alto - entre * (carriles - 1)) / carriles));
  const cw = crecer(tel ? 100 : 146, tel ? 184 : 228);
  const filas = Array.from({ length: carriles }, (_, k) => ({ k, hilera: new Hilera(cw, sep, x0, ancho), notas: [] as { p: Punto; x: number }[] }));
  const fichas: { p: Punto; x: number; top: number; xBarra: number }[] = [];
  const sobran: Punto[] = [];
  {
    // De lejos la ficha es para el texto: lo escrito a mano lleva su símbolo. De cerca se ve la letra.
    const dice = (p: Punto) => !!p.nota.contenido || (p.aMano && cerca > 0.35);
    // Donde hay sitio, también los subrayados sin nota. Donde no, antes lo que escribiste.
    const vecinas = (i: number) => {
      let n = 1;
      for (let k = i - 1; k >= 0 && xs[i] - xs[k] < cw * 1.5; k--) n++;
      for (let k = i + 1; k < xs.length && xs[k] - xs[i] < cw * 1.5; k++) n++;
      return n;
    };
    h.puntos.forEach((p, i) => {
      if (!dice(p) && (cerca < 0.6 || p.nota.tipo === "marcador" || vecinas(i) > carriles * 3)) return;
      const x = sitio(p, i);
      let mejor: (typeof filas)[number] | undefined, menor = Infinity;
      for (const f of filas) {
        const { desvio } = f.hilera.probar(x - cw / 2);
        if (desvio <= cw * (0.45 + 0.8 * cerca) && desvio + f.k * 24 < menor) { menor = desvio + f.k * 24; mejor = f; }
      }
      if (!mejor) { sobran.push(p); return; }
      mejor.hilera.poner(x - cw / 2);
      mejor.notas.push({ p, x });
    });
    for (const f of filas) f.hilera.posiciones().forEach((x, i) =>
      fichas.push({ p: f.notas[i].p, xBarra: f.notas[i].x, x, top: y0 + inicioFichas + f.k * (ch + entre) }));
    fichas.sort((a, b) => a.x - b.x);
  }
  // Lo que no cupo, junto por días: «más notas». Solo de cerca; de lejos, las barras ya lo dicen.
  const mas: { t: number; x: number }[] = [];
  if (nivel === "dia") for (const p of sobran) {
    const dia = Math.floor(p.t);
    if (mas.at(-1)?.t !== dia) mas.push({ t: dia, x: (X(dia) + X(Math.min(h.hoy, dia + 1))) / 2 });
  }
  return { px, W, H, tel, x0, X, xHoy, ancho, y0, nivel, yPista, suelo, cubiertas, barras, simbolos, fichas, mas, cw, ch, cerca,
    largoBarra, celda, rotulo, inicioFichas };
}

/** El alto máximo de una portada, de lejos y de cerca. Es un tope: que haya sitio no las hace crecer. */
export const ALTO_PORTADA = { grande: [72, 135], tel: [51, 72] } as const;
const FILAS = { grande: 4, tel: 2 }; // más ya sería un muro de portadas
const DEDO = 48; // lo que se toca nunca es más estrecho, aunque el dibujo sí lo sea

// De cerca, cada portada lleva su título al lado. Si así no caben todas, van solas. Si ni solas, se achican
// un poco, y las que aún chocan se apilan.
function acomodarCubiertas(tramos: readonly Tramo[], X: (t: number) => number, alto: number, x0: number, ancho: number, W: number, tel: boolean, baja: number) {
  const [lejos, cerca] = ALTO_PORTADA[tel ? "tel" : "grande"];
  const mayor = Math.min(lejos + (cerca - lejos) * baja, alto), sep = tel ? 4 : 9;
  const centro = (t: Tramo) => (X(t.desde) + X(t.hasta)) / 2;
  const orden = [...tramos].sort((a, b) => centro(a) - centro(b));
  const juntos = Math.max(1, ...orden.map(t => orden.filter(o => o.desde <= t.desde && o.hasta > t.desde).length));
  const probar = (h: number, conTitulo: boolean, apilar: boolean) => {
    const w = Math.round(h * 2 / 3), celda = conTitulo ? w + (tel ? 84 : 112) : Math.max(DEDO, w);
    const cuantas = Math.max(1, Math.min(FILAS[tel ? "tel" : "grande"], Math.floor((alto + sep) / (Math.max(DEDO, h) + sep))));
    const filas = Array.from({ length: cuantas }, () => ({ hilera: new Hilera(celda, sep, x0 - celda / 3, ancho - 8), suyas: [] as Cubierta[] }));
    const todas: Cubierta[] = [];
    if (!apilar && juntos > cuantas * Math.max(1, Math.floor(W * 0.8 / (celda + sep)))) return;
    for (const t of orden) {
      const ideal = centro(t) - celda / 2;
      let mejor = -1, coste = Infinity;
      filas.forEach((f, k) => {
        const { desvio } = f.hilera.probar(ideal);
        if (desvio <= celda * 1.15 && desvio + k * celda * 0.35 < coste) { coste = desvio + k * celda * 0.35; mejor = k; }
      });
      if (mejor < 0) {
        if (!apilar) return;
        // Se suma al mazo del vecino más cercano.
        const cercana = filas.map(f => f.suyas.at(-1)!).filter(Boolean).sort((a, b) => centro(b.tramos.at(-1)!) - centro(a.tramos.at(-1)!))[0];
        cercana.tramos.push(t);
        continue;
      }
      filas[mejor].hilera.poner(ideal);
      const c: Cubierta = { tramos: [t], fila: mejor };
      filas[mejor].suyas.push(c);
      todas.push(c);
    }
    return { w, h: Math.round(h), celda, altoCelda: Math.round(Math.max(DEDO, h)), conTitulo, sep, filas: cuantas, todas };
  };
  // Por debajo del ancho del dedo, achicar el dibujo ya no hace sitio a los lados.
  const menor = Math.min(mayor, Math.max(mayor * 0.85, DEDO * 1.5));
  return (baja > 0.7 ? probar(mayor, true, false) : undefined) ?? probar(mayor, false, false) ?? probar((mayor + menor) / 2, false, false) ?? probar(menor, false, true)!;
}

/**
 * Dónde está cada portada mirando desde `izq`. Se queda a la vista mientras su lectura pase por la
 * pantalla, así que un libro largo te acompaña. Es lo único que se recalcula al arrastrar.
 * `x` es el borde de lo que se toca; `medio`, el centro del dibujo.
 */
export function situarCubiertas(pl: Plano, izq: number) {
  const { w, celda, altoCelda, conTitulo, sep, filas, todas } = pl.cubiertas;
  const puestas: { c: Cubierta; x: number; medio: number; top: number; pie: number; yPie: number }[] = [];
  for (let k = 0; k < filas; k++) {
    const suyas = todas.filter(c => c.fila === k).map(c => {
      const a = pl.X(c.tramos[0].desde), b = Math.max(a, ...c.tramos.map(t => pl.X(t.hasta)));
      // El medio de la parte que se ve. Con una portada de margen, entran y salen por el borde sin saltos.
      const dentro = (x: number) => Math.max(a, Math.min(b, x));
      return { c, a, b, ideal: (dentro(izq - celda) + dentro(izq + pl.W + celda)) / 2 };
    }).sort((p, q) => p.ideal - q.ideal);
    const hilera = new Hilera(celda, sep, pl.x0 - celda / 3, pl.ancho - 8);
    suyas.forEach(s => hilera.poner(s.ideal - celda / 2));
    hilera.posiciones().forEach((x, i) => {
      const { c, a, b } = suyas[i], medio = x + (conTitulo ? w : celda) / 2;
      puestas.push({ c, x, medio, top: pl.suelo - altoCelda - k * (altoCelda + sep), pie: Math.max(a, Math.min(b, medio)), yPie: pl.yPista(c.tramos[0]) });
    });
  }
  return puestas;
}

const hilo = (xa: number, ya: number, xb: number, yb: number) => {
  const dy = yb - ya;
  return `M${xa},${ya} C${xa + (xb - xa) * 0.35},${ya + dy * 0.35} ${xa + (xb - xa) * 0.9},${ya + dy * 0.6} ${xb},${yb}`;
};

export const hiloDeCubierta = (p: { medio: number; top: number; pie: number; yPie: number }, pl: Plano, ox: number) =>
  hilo(p.pie - ox, p.yPie, p.medio - ox, p.top + pl.cubiertas.altoCelda);

/** El color del libro, corregido para que se vea sobre el papel de día y de noche. */
export const tinte = (libro: Tramo["libro"]) => colorDeTrazo(libro.color);
const colorDe = (p: Punto) => p.nota.color && /^#[0-9a-f]{6}$/i.test(p.nota.color) ? p.nota.color : COLOR;
const esMargen = (p: Punto) => p.nota.tipo !== "subrayado" && p.nota.tipo !== "marcador";

/** Todo menos las portadas, entre `a` y `b`. Las coordenadas son relativas a `a`. */
export function pintarVentana(h: Historia, pl: Plano, a: number, b: number, foco?: string) {
  const { X, x0, y0, tel, px, nivel, xHoy, largoBarra } = pl;
  const ox = a;
  const R = (x: number) => +(x - ox).toFixed(1);
  const ta = h.escala.t(Math.max(0, (a - x0) / px)), tb = Math.min(h.hoy, h.escala.t(Math.max(0, (b - x0) / px)));
  const seVe = (x1: number, x2: number) => x2 >= a && x1 <= b;
  const lejos = (libro: string) => foco && foco !== libro ? " lejano" : "";
  let svg = "", html = "";

  // La espina: firme hasta hoy y punteada en lo que falta.
  const xa = Math.max(a, x0), xb = Math.min(b, xHoy);
  if (xb > xa) svg += `<line x1="${R(xa)}" y1="${y0}" x2="${R(xb)}" y2="${y0}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}"/>`;
  const fin = pl.ancho - (tel ? 26 : 40), op = tel ? 26 : 40, cola = tel ? 20 : 30;
  if (seVe(xHoy, pl.ancho)) svg += `<path d="M${R(xHoy)},${y0} H${R(fin)} l${cola},${-cola * 0.8} M${R(fin)},${y0} l${cola},${cola * 0.8}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 5" fill="none"/>`;
  if (seVe(x0 - op, x0 + op)) svg += `<path d="M${R(x0 - 4)},${y0 - op} Q${R(x0 + op * 0.55)},${y0} ${R(x0 - 4)},${y0 + op}" fill="none" stroke="var(--tinta)" stroke-width="1.6"/>`;

  // Los pliegues: el tiempo sin libros se dobla. Se ve que está, y cuál es, sin decir nada más.
  for (const p of h.escala.pliegues) {
    const p1 = X(p.desde), p2 = X(p.hasta), medio = (p1 + p2) / 2, ancho = p2 - p1;
    if (!seVe(p1, p2) || ancho < 7) continue;
    const m = Math.min(4, ancho / 4), al = tel ? 7 : 9;
    svg += `<rect x="${R(medio - m)}" y="${y0 - 4}" width="${2 * m}" height="8" fill="var(--papel)"/>` +
      `<path d="M${R(medio - m - 2)},${y0 + al} l4,${-2 * al} M${R(medio + m - 2)},${y0 + al} l4,${-2 * al}" stroke="var(--tinta)" stroke-width="1.4"/>`;
    if (ancho > (tel ? 120 : 150)) html += `<span class="pliegue" style="left:${R(medio)}px; top:${y0 - (tel ? 30 : 38)}px">${nombrar(p.desde, p.hasta - 1).toLowerCase()}</span>`;
  }

  // Vértebras y sus nombres.
  const muesca = tel ? 5 : 7;
  let finRotulo = -Infinity;
  const letra = tel ? 5.4 : 6.2;
  const yRotulo = y0 + pl.rotulo;
  let previo: number | undefined; // el último nombre escrito: si cambia el mes o el año, el siguiente lo dice
  for (const p of tb > ta ? periodosEntre(nivel, ta, tb) : []) {
    const p1 = X(Math.max(p.desde, h.desde)), p2 = X(Math.min(p.hasta, h.hoy)), ancho = p2 - p1;
    if (p.desde >= h.desde) {
      const mayor = nivel === "dia" ? esPrimeroDeMes(p.desde) : nivel === "mes" && esEnero(p.desde);
      const al = mayor ? muesca * 1.9 : muesca;
      if (ancho > 3) svg += `<line x1="${R(p1)}" y1="${y0 - al}" x2="${R(p1)}" y2="${y0 + al}" stroke="var(--tinta)" stroke-width="${mayor ? 1.8 : 1.2}"/>`;
    }
    const texto = nivel === "ano" ? rotuloDeAno(p.desde) :
      nivel === "mes" ? rotuloDeMes(p.desde, ancho < 70) + (previo === undefined || !mismoAno(previo, p.desde) ? " " + rotuloDeAno(p.desde) : "") :
      rotuloDeDia(p.desde, ancho > 46) + (previo === undefined || !mismoMes(previo, p.desde) ? " " + rotuloDeMes(p.desde, true) : "") +
        (previo !== undefined && !mismoAno(previo, p.desde) ? " " + rotuloDeAno(p.desde) : "");
    // El nombre va en el medio de lo que se ve de su vértebra.
    const v1 = Math.max(p1, a + pl.W * 0.6), v2 = Math.min(p2, b - pl.W * 0.6), centro = ancho > pl.W * 0.4 && v2 > v1 ? (v1 + v2) / 2 : (p1 + p2) / 2;
    const mitad = texto.length * letra / 2;
    if (centro - mitad > finRotulo + 5 && (ancho > 9 || nivel === "ano")) {
      finRotulo = centro + mitad;
      previo = p.desde;
      html += `<span class="num" style="left:${R(centro)}px; top:${yRotulo}px">${texto}</span>`;
    }
    // Un mes o un día en blanco no se abre: no hay nada que ver dentro.
    if (ancho > 6 && pasoAlgo(h, p)) html += `<button class="vertebra-zona" tabindex="-1" data-periodo="${nivel}:${Math.max(p.desde, h.desde)}" aria-label="Acercar a ${esc(nivel === "ano" ? rotuloDeAno(p.desde) : nombrar(p.desde, p.hasta - 1))}" style="left:${R(p1)}px; width:${ancho.toFixed(1)}px; top:${y0 - (tel ? 22 : 30)}px; height:${tel ? 70 : 100}px"></button>`;
  }

  // Los tramos: de cuándo a cuándo estuvo cada libro. Más fuerte, los días que consta que se leyó.
  const grueso = tel ? 3.2 : 5;
  for (const t of h.tramos) {
    const p1 = X(t.desde), p2 = Math.max(p1 + 3, X(t.hasta)), y = pl.yPista(t);
    if (!seVe(p1, Math.max(p2, t.final === "leyendo" ? xHoy : 0))) continue;
    const v1 = R(Math.max(p1, a - 9)), v2 = R(Math.min(p2, b + 9)), color = tinte(t.libro);
    svg += `<g class="tramo-libro${lejos(t.libro.id)}" style="--c:${color}">`;
    const seguido = px < 2.5;
    svg += `<line class="${seguido ? "" : "tenue"}" x1="${v1}" y1="${y}" x2="${v2}" y2="${y}" stroke-width="${seguido ? grueso : 1.4}"/>`;
    if (!seguido) for (const [d1, d2] of t.dias) {
      const s1 = X(d1) + 0.6, s2 = X(d2) - 0.6;
      if (seVe(s1, s2)) svg += `<line x1="${R(Math.max(s1, a - 9))}" y1="${y}" x2="${R(Math.min(s2, b + 9))}" y2="${y}" stroke-width="${grueso}"/>`;
    }
    // Terminado: el tramo se cierra. Aún abierto: sigue en puntos hasta hoy. Dejado: solo se acaba.
    if (t.final === "terminado") svg += `<path d="M${R(p2)},${y - (tel ? 4 : 5.5)} v${tel ? 8 : 11}" stroke-width="${tel ? 2 : 2.6}"/>`;
    if (t.final === "leyendo" && xHoy - p2 > 5) svg += `<line class="tenue" x1="${v2}" y1="${y}" x2="${R(xHoy)}" y2="${y}" stroke-width="1.6" stroke-dasharray="1.5 4"/>`;
    svg += "</g>";
  }
  // Con un libro destacado, unos arcos cosen sus temporadas.
  if (foco) {
    const suyos = h.tramos.filter(t => t.libro.id === foco);
    suyos.slice(1).forEach((t, i) => {
      const p1 = X(suyos[i].hasta), p2 = X(t.desde), alto = Math.min(tel ? 26 : 44, 8 + (p2 - p1) * 0.08);
      if (seVe(p1, p2)) svg += `<path class="arco" d="M${R(p1)},${pl.yPista(suyos[i])} Q${R((p1 + p2) / 2)},${Math.min(pl.yPista(suyos[i]), pl.yPista(t)) - alto * 2} ${R(p2)},${pl.yPista(t)}"/>`;
    });
  }

  // Los hilos de las fichas van debajo de las barras.
  for (const f of pl.fichas) {
    if (!seVe(f.x - 60, f.x + pl.cw + 60)) continue;
    const c = esMargen(f.p) ? "var(--tinta)" : f.p.nota.tipo === "marcador" ? "var(--acento)" : colorDeTrazo(colorDe(f.p));
    svg += `<path class="hilo-nota${lejos(f.p.libro.id)}" d="${hilo(R(f.xBarra), y0 + largoBarra, R(amarre(f.xBarra, f.x, pl.cw, 8)), f.top)}" stroke="${c}"/>`;
  }
  // Cada barra nace en el tramo de su libro: así se sabe de cuál es, también con varios a la vez.
  // Las del mismo color van en un solo trazo: cinco años son cientos de barras y una docena de elementos.
  const fino = Math.min(tel ? 1.5 : 2, 1.1 + px * 0.2), radio = tel ? 2 : 2.6;
  const trazos = new Map<string, string>();
  const trazar = (clave: string, d: string) => trazos.set(clave, (trazos.get(clave) ?? "") + d);
  let cintas = "";
  for (const { p, x } of pl.barras) {
    if (x < a || x > b) continue;
    const cls = lejos(p.libro.id);
    if (p.nota.tipo === "marcador") {
      const w = fino + (tel ? 2 : 3), al = largoBarra - 1;
      cintas += `<path class="${cls}" d="M${R(x - w / 2)},${y0 + 1} h${w} v${al} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>`;
      continue;
    }
    trazar(`${cls}|barra|${esMargen(p) ? "var(--tinta)" : `color-mix(in oklab, ${colorDe(p)} 65%, ${colorDeTrazo(colorDe(p))})`}`, `M${R(x)},${y0 + 2}V${y0 + largoBarra}`);
    if (px < 4) continue;
    const y = p.tramo ? pl.yPista(p.tramo) : y0;
    trazar(`${cls}|raiz|${tinte(p.libro)}`, `M${R(x)},${y + radio}V${y0 - 1}`);
    trazar(`${cls}|nudo|${tinte(p.libro)}`, `M${R(x - radio)},${y}a${radio},${radio} 0 1 0 ${2 * radio},0a${radio},${radio} 0 1 0 ${-2 * radio},0`);
  }
  for (const [clave, d] of [...trazos].sort((p, q) => Number(p[0].includes("|nudo|")) - Number(q[0].includes("|nudo|")))) {
    const [cls, que, color] = clave.split("|");
    svg += `<path class="${que}${cls}" d="${d}" stroke="${color}" stroke-width="${que === "barra" ? fino : que === "raiz" ? 1 : 1.4}" fill="${que === "nudo" ? "var(--papel)" : "none"}" stroke-linecap="round"/>`;
  }
  svg += cintas;
  for (const s of pl.simbolos) {
    if (!seVe(s.x, s.x + pl.celda)) continue;
    const c = s.x + pl.celda / 2, lugar = s.p.nota.tipo === "nota_libro" ? "libro" : s.p.nota.tipo === "nota_capitulo" ? "capitulo" : "suelta";
    if (Math.abs(c - s.xBarra) > 3) svg += `<path class="${lejos(s.p.libro.id)}" d="M${R(s.xBarra)},${y0 + largoBarra - 1} L${R(c)},${y0 + largoBarra + 6}" stroke="var(--tinta)" fill="none"/>`;
    html += `<button class="simbolo abajo${lejos(s.p.libro.id)}" data-nota="${esc(s.p.nota.id)}" aria-label="${esc(nombreDeMano(lugar, s.p.nota.ancla?.cita))}, ${esc(s.p.libro.titulo)}" style="left:${R(s.x)}px; top:${y0 + largoBarra - 8}px; width:${pl.celda}px; height:${tel ? 48 : 58}px">${simbolo(lugar)}</button>`;
  }
  const cuerpo = (tel ? 10.8 : 12) + pl.cerca * (tel ? 1 : 1.2);
  for (const f of pl.fichas) {
    if (!seVe(f.x, f.x + pl.cw)) continue;
    const n = f.p.nota, clase = esMargen(f.p) ? "margen" : n.tipo === "marcador" ? "marcador" : "";
    html += `<button class="fichita ${clase}${pl.cerca > 0.35 ? " completa" : ""}${lejos(f.p.libro.id)}" data-nota="${esc(n.id)}" style="left:${R(f.x)}px; top:${f.top}px; width:${pl.cw}px; height:${pl.ch}px; font-size:${cuerpo.toFixed(1)}px; --c:${colorDe(f.p)}; --t:${colorDeTrazo(colorDe(f.p))}; --libro:${tinte(f.p.libro)}">${contenido(f.p, pl.cerca, pl.ch, tel)}</button>`;
  }
  const chip = tel ? 74 : 92;
  let finChip = -Infinity;
  for (const m of pl.mas) {
    if (m.x < finChip + chip / 2 + 4 || !seVe(m.x - chip, m.x + chip)) continue;
    finChip = m.x + chip / 2;
    html += `<button class="fichita apilada" data-mas="${m.t}" aria-label="Más notas del ${diaEntero(m.t)}" style="left:${R(m.x - chip / 2)}px; top:${pl.H - (tel ? 24 : 33)}px; width:${chip}px; height:${tel ? 21 : 27}px">más notas</button>`;
  }
  if (seVe(xHoy - 40, xHoy + 40)) {
    svg += `<line x1="${R(xHoy)}" y1="${y0 - (tel ? 14 : 20)}" x2="${R(xHoy)}" y2="${y0 + (tel ? 14 : 20)}" stroke="var(--acento)" stroke-width="2"/>`;
    html += `<span class="aqui" style="left:${R(xHoy + (tel ? 22 : 30))}px; top:${y0 + (tel ? 8 : 12)}px">Hoy</span>`;
  }
  return `<svg aria-hidden="true" width="${Math.round(b - a)}" height="${pl.H}">${svg}</svg>${html}`;
}

const mano = (p: Punto, corte: "ficha" | "leer" | "hoja") =>
  p.aMano ? `<span class="a-mano corte-${corte}" data-hoja="${esc(p.nota.id)}" data-corte="${corte}">Escrita a mano</span>` : "";

// De lejos, unas palabras. De cerca, de qué libro es, la cita marcada, la nota y la letra.
function contenido(p: Punto, cerca: number, alto: number, tel: boolean) {
  const nota = esc(sinMarkdown(p.nota.contenido)), cita = p.nota.ancla?.cita ?? "";
  if (cerca <= 0.35) return `<span class="t">${nota}</span>`;
  const libro = `<span class="de">${esc(p.libro.titulo)}</span>`;
  const partes = comienzoYFinal(cita, alto > 90 && !p.aMano ? (tel ? 84 : 120) : 56).map(esc).join(' <span class="salto-texto">…</span> ');
  return `<span class="dentro">${libro}${cita ? `<span class="q ${p.nota.estilo ?? "fondo"}">${partes}</span>` : ""}${nota ? `<span class="n">${nota}</span>` : ""}${mano(p, "ficha")}</span>`;
}

const ROTULO: Partial<Record<Punto["nota"]["tipo"], string>> = {
  marcador: "Esquina doblada", nota_margen: "Al margen", nota_capitulo: "Nota del capítulo", nota_libro: "Cuaderno del libro",
};

/** La nota entera: en la ficha desplegada y en «Leer». */
export function notaEntera(p: Punto, corte: "leer" | "hoja") {
  const cita = p.nota.ancla?.cita, texto = sinMarkdown(p.nota.contenido);
  return (ROTULO[p.nota.tipo] ? `<span class="rotulo">${ROTULO[p.nota.tipo]}</span>` : "") +
    (cita ? `<span class="q ${p.nota.estilo ?? "fondo"}" style="--c:${colorDe(p)};--t:${colorDeTrazo(colorDe(p))}">${esc(cita)}</span>` : "") +
    (texto ? `<span class="n">${esc(texto)}</span>` : "") + mano(p, corte);
}

/** Lo que dice el pie de la portada. Nada si no hay nada especial que contar. */
export function pieDeCubierta(t: Tramo): string {
  return t.origen === "retomado" ? "Retomado" : t.origen === "releido" ? "Releído" : "";
}

/** Una frase para quien no ve el dibujo, y para el título al pasar el ratón. */
export function relatoDeTramo(t: Tramo): string {
  const { titulo, autor, quitado } = t.libro;
  const cuando = `${{ primera: "lo empezaste", retomado: "lo retomaste", releido: "volviste a leerlo" }[t.origen]} el ${diaEntero(t.desde)}` +
    (t.final === "terminado" ? ` y lo terminaste el ${diaEntero(t.hasta - 1)}` : "");
  return `«${titulo}»${autor ? ", de " + autor : ""}: ${cuando}.${quitado ? " Ya no está en tu biblioteca." : ""}`;
}

export function marcoDeMiniatura(h: Historia, w: number, [a, b]: [number, number]) {
  const X = (t: number) => h.escala.u(t) / h.escala.total * w, x = Math.max(0.5, X(a) - 1);
  return [x, Math.min(w - x - 0.5, Math.max(4, X(b) - x + 1))];
}

/** Toda la historia en pequeño, con lo que se está viendo entre corchetes. */
export function miniaturaHistoria(h: Historia, w: number, ver?: [number, number], foco?: string) {
  const alto = 18, X = (t: number) => +(h.escala.u(t) / h.escala.total * w).toFixed(1);
  const pistas = Math.max(1, ...h.tramos.map(t => t.pista + 1)), paso = Math.min(3, 10 / pistas);
  const tramos = h.tramos.map(t => `<line x1="${X(t.desde)}" x2="${Math.max(X(t.desde) + 1.5, X(t.hasta))}" y1="${11 - t.pista * paso}" y2="${11 - t.pista * paso}" stroke="${foco && t.libro.id !== foco ? "var(--borde)" : tinte(t.libro)}" stroke-width="${Math.max(1.4, paso * 0.8)}"/>`).join("");
  const [mx, mw] = ver ? marcoDeMiniatura(h, w, ver) : [];
  const marco = ver ? `<rect class="marco" x="${mx}" y="0.5" width="${mw}" height="${alto - 1}" fill="none" stroke="var(--acento)" stroke-width="1.3"/>` : "";
  return `<svg width="${w}" height="${alto}" aria-hidden="true"><line x1="0" x2="${w}" y1="14.5" y2="14.5" stroke="var(--tinta)" stroke-width="1.4"/>${tramos}${marco}</svg>`;
}

export { diaCorto, diaEntero };

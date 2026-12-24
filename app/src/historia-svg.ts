// El marcado de la historia lectora: la espina, los tramos, las barras y los nombres. Solo lo que cae
// en la ventana que se pide. Dónde va cada cosa lo decide core/acomodo-historia.ts.
import { marcoDeMiniatura, type Plano, type situarCubiertas } from "./core/acomodo-historia";
import { abreOtro, nombrar, pasoAlgo, periodosEntre, rotulo, type Historia, type LibroLeido, type Momento } from "./core/historia";
import type { Nota } from "./core/notas";
import { esc } from "./pez";
import { colorDeTrazo } from "./tema-libro";

const HEX = /^#[0-9a-f]{6}$/i; // lo que llega de Drive no se escribe en el marcado sin mirarlo
const SUBRAYADO = "#edc74b";

/** El color del libro, corregido para que se vea sobre el papel de día y de noche. */
export const tinte = ({ color }: LibroLeido) => color && HEX.test(color) ? colorDeTrazo(color) : "var(--tenue)";

/** El color de una barra: el del subrayado, a medio camino de su versión oscura, como en la espina de un libro. */
function tintaDe(nota: Nota) {
  if (nota.tipo !== "subrayado") return "var(--tinta)";
  const color = nota.color && HEX.test(nota.color) ? nota.color : SUBRAYADO;
  return `color-mix(in oklab, ${color} 65%, ${colorDeTrazo(color)})`;
}

/** El hilo que une la portada con su tramo. */
export function hiloDeCubierta(p: ReturnType<typeof situarCubiertas>[number], pl: Plano, desde: number) {
  const xa = p.pie - desde, ya = p.yPie, xb = p.medio - desde, yb = p.top + pl.cubiertas.altoCelda;
  const dx = xb - xa, dy = yb - ya;
  return `M${xa},${ya} C${xa + dx * 0.35},${ya + dy * 0.35} ${xa + dx * 0.9},${ya + dy * 0.6} ${xb},${yb}`;
}

/** Todo menos las portadas, entre `a` y `b`. Las coordenadas son relativas a `a`. `foco`: el libro que se señala. */
export function pintarVentana(h: Historia, pl: Plano, a: number, b: number, foco?: string) {
  const { X, x0, y0, tel, px, nivel, xHoy, largoBarra } = pl;
  const R = (x: number) => +(x - a).toFixed(1);
  const momento = (x: number) => h.escala.momento(Math.max(0, Math.min(h.escala.total, (x - x0) / px)));
  const ta = momento(a), tb = momento(b);
  const seVe = (x1: number, x2: number) => x2 >= a && x1 <= b;
  const suave = (libroId: string) => foco && foco !== libroId ? "lejano" : "";
  let svg = "", html = "";

  // La espina: firme hasta hoy y punteada en lo que falta.
  const xa = Math.max(a, x0), xb = Math.min(b, xHoy);
  if (xb > xa) svg += `<line x1="${R(xa)}" y1="${y0}" x2="${R(xb)}" y2="${y0}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}"/>`;
  const fin = pl.ancho - (tel ? 26 : 40), op = tel ? 26 : 40, cola = tel ? 20 : 30;
  if (seVe(xHoy, pl.ancho)) svg += `<path d="M${R(xHoy)},${y0} H${R(fin)} l${cola},${-cola * 0.8} M${R(fin)},${y0} l${cola},${cola * 0.8}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 5" fill="none"/>`;
  if (seVe(x0 - op, x0 + op)) svg += `<path d="M${R(x0 - 4)},${y0 - op} Q${R(x0 + op * 0.55)},${y0} ${R(x0 - 4)},${y0 + op}" fill="none" stroke="var(--tinta)" stroke-width="1.6"/>`;

  // El tiempo sin libros se dobla. Se ve que está, y cuál es, sin decir nada más.
  for (const { desde, hasta } of h.escala.pliegues) {
    const p1 = X(desde), p2 = X(hasta), medio = (p1 + p2) / 2, ancho = p2 - p1;
    if (!seVe(p1, p2) || ancho < 7) continue;
    const m = Math.min(4, ancho / 4), alto = tel ? 7 : 9;
    svg += `<rect x="${R(medio - m)}" y="${y0 - 4}" width="${2 * m}" height="8" fill="var(--papel)"/>` +
      `<path class="pliegue" d="M${R(medio - m - 2)},${y0 + alto} l4,${-2 * alto} M${R(medio + m - 2)},${y0 + alto} l4,${-2 * alto}" stroke="var(--tinta)" stroke-width="1.4"/>`;
    if (ancho > (tel ? 120 : 150)) html += `<span class="sin-libros" style="left:${R(medio)}px; top:${y0 - (tel ? 30 : 38)}px">${nombrar(desde, hasta - 1).toLowerCase()}</span>`;
  }

  // Vértebras y sus nombres. Un periodo en blanco no se abre: no hay nada que ver dentro.
  const muesca = tel ? 5 : 7, letra = tel ? 5.4 : 6.2;
  let finRotulo = -Infinity, previo: Momento | undefined;
  for (const p of tb > ta ? periodosEntre(nivel, ta, tb) : []) {
    const p1 = X(Math.max(p.desde, h.desde)), p2 = X(Math.min(p.hasta, h.hoy)), ancho = p2 - p1;
    if (p.desde >= h.desde && ancho > 3) {
      const mayor = abreOtro(p), alto = mayor ? muesca * 1.9 : muesca;
      svg += `<line x1="${R(p1)}" y1="${(y0 - alto).toFixed(1)}" x2="${R(p1)}" y2="${(y0 + alto).toFixed(1)}" stroke="var(--tinta)" stroke-width="${mayor ? 1.8 : 1.2}"/>`;
    }
    const texto = rotulo(p, previo, ancho < (nivel === "mes" ? 70 : 46));
    // El nombre va en el medio de lo que se ve de su vértebra.
    const v1 = Math.max(p1, a + pl.W * 0.6), v2 = Math.min(p2, b - pl.W * 0.6);
    const centro = ancho > pl.W * 0.4 && v2 > v1 ? (v1 + v2) / 2 : (p1 + p2) / 2, mitad = texto.length * letra / 2;
    if (centro - mitad > finRotulo + 5 && (ancho > 9 || nivel === "ano")) {
      finRotulo = centro + mitad;
      previo = p.desde;
      html += `<span class="num" style="left:${R(centro)}px; top:${pl.yRotulo}px">${texto}</span>`;
    }
    if (nivel !== "dia" && ancho > 6 && pasoAlgo(h, p)) {
      html += `<button class="vertebra-zona" tabindex="-1" data-periodo="${nivel}:${p.desde}" aria-label="Acercar a ${nombrar(p.desde, p.hasta - 1)}" ` +
        `style="left:${R(p1)}px; width:${ancho.toFixed(1)}px; top:${y0 - (tel ? 22 : 30)}px; height:${tel ? 70 : 100}px"></button>`;
    }
  }

  // Los tramos: de cuándo a cuándo estuvo cada libro. Más fuerte, los días que consta que se leyó.
  const grueso = tel ? 3.2 : 5, seguido = px < 2.5;
  for (const t of h.temporadas) {
    const p1 = X(t.desde), p2 = Math.max(p1 + 3, X(t.hasta)), y = pl.yPista(t);
    if (!seVe(p1, Math.max(p2, t.final === "leyendo" ? xHoy : 0))) continue;
    const v1 = R(Math.max(p1, a - 9)), v2 = R(Math.min(p2, b + 9));
    svg += `<g class="tramo-libro ${suave(t.libro.libroId)}" style="--c:${tinte(t.libro)}">` +
      `<line class="${seguido ? "" : "tenue"}" x1="${v1}" y1="${y}" x2="${v2}" y2="${y}" stroke-width="${seguido ? grueso : 1.4}"/>`;
    if (!seguido) for (const [d1, d2] of t.dias) {
      const s1 = X(d1) + 0.6, s2 = X(d2) - 0.6;
      if (seVe(s1, s2)) svg += `<line x1="${R(Math.max(s1, a - 9))}" y1="${y}" x2="${R(Math.min(s2, b + 9))}" y2="${y}" stroke-width="${grueso}"/>`;
    }
    // Terminado: un tope. Aún abierto: sigue en puntos hasta hoy. Dejado: solo se acaba.
    if (t.terminadoEl !== undefined) svg += `<path class="tope" d="M${R(Math.max(p1 + 3, X(t.terminadoEl + 1)))},${y - (tel ? 4 : 5.5)} v${tel ? 8 : 11}" stroke-width="${tel ? 2 : 2.6}"/>`;
    if (t.final === "leyendo" && xHoy - p2 > 5) svg += `<line class="tenue" x1="${v2}" y1="${y}" x2="${R(xHoy)}" y2="${y}" stroke-width="1.6" stroke-dasharray="1.5 4"/>`;
    svg += "</g>";
  }

  // Cada barra nace en el tramo de su libro: así se sabe de cuál es, también con varios a la vez.
  // Las del mismo color van en un solo trazo: cinco años son cientos de barras y una docena de elementos.
  const fino = Math.min(tel ? 1.5 : 2, 1.1 + px * 0.2), radio = tel ? 2 : 2.6;
  const trazos = { barra: new Map<string, string>(), raiz: new Map<string, string>(), nudo: new Map<string, string>() };
  const trazar = (que: keyof typeof trazos, clave: string, d: string) => trazos[que].set(clave, (trazos[que].get(clave) ?? "") + d);
  let cintas = "";
  for (const { punto, x } of pl.barras) {
    if (x < a || x > b) continue;
    const { nota, temporada } = punto, { libro } = temporada, clase = suave(libro.libroId);
    if (nota.tipo === "marcador") { // una cinta, como en la espina de un libro
      const w = fino + (tel ? 2 : 3), alto = largoBarra - 1;
      cintas += `<path class="cinta ${clase}" d="M${R(x - w / 2)},${y0 + 1} h${w} v${alto} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>`;
      continue;
    }
    trazar("barra", clase + "|" + tintaDe(nota), `M${R(x)},${y0 + 2}V${y0 + largoBarra}`);
    if (px < 4) continue;
    const y = pl.yPista(temporada), clave = clase + "|" + tinte(libro);
    trazar("raiz", clave, `M${R(x)},${y + radio}V${y0 - 1}`);
    trazar("nudo", clave, `M${R(x - radio)},${y}a${radio},${radio} 0 1 0 ${2 * radio},0a${radio},${radio} 0 1 0 ${-2 * radio},0`);
  }
  const anchos = { barra: fino, raiz: 1, nudo: 1.4 };
  for (const que of ["barra", "raiz", "nudo"] as const) for (const [clave, d] of trazos[que]) {
    const [clase, color] = clave.split("|");
    svg += `<path class="${que} ${clase}" d="${d}" stroke="${color}" stroke-width="${anchos[que]}" fill="${que === "nudo" ? "var(--papel)" : "none"}" stroke-linecap="round"/>`;
  }
  svg += cintas;

  if (seVe(xHoy - 60, xHoy + 60)) {
    svg += `<line x1="${R(xHoy)}" y1="${y0 - (tel ? 14 : 20)}" x2="${R(xHoy)}" y2="${y0 + (tel ? 14 : 20)}" stroke="var(--acento)" stroke-width="2"/>`;
    html += `<span class="aqui" style="left:${R(xHoy + (tel ? 22 : 30))}px; top:${y0 + (tel ? 8 : 12)}px">Hoy</span>`;
  }
  return `<svg aria-hidden="true" width="${Math.round(b - a)}" height="${pl.H}">${svg}</svg>${html}`;
}

/** Toda la historia en pequeño, con un marco en lo que se está viendo. */
export function miniaturaHistoria(h: Historia, w: number, ver: readonly [Momento, Momento]) {
  const X = (t: Momento) => +(h.escala.sitio(t) / h.escala.total * w).toFixed(1);
  const pistas = Math.max(1, ...h.temporadas.map(t => t.pista + 1)), paso = Math.min(3, 10 / pistas);
  const tramos = h.temporadas.map(t => {
    const x = X(t.desde), y = 11 - t.pista * paso;
    return `<line x1="${x}" x2="${Math.max(x + 1.5, X(t.hasta))}" y1="${y}" y2="${y}" stroke="${tinte(t.libro)}" stroke-width="${Math.max(1.4, paso * 0.8)}"/>`;
  }).join("");
  const { x, ancho } = marcoDeMiniatura(h, w, ver);
  return `<svg width="${w}" height="18" aria-hidden="true"><line x1="0" x2="${w}" y1="14.5" y2="14.5" stroke="var(--tinta)" stroke-width="1.4"/>${tramos}` +
    `<rect class="marco" x="${x}" y="0.5" width="${ancho}" height="17" fill="none" stroke="var(--acento)" stroke-width="1.3"/></svg>`;
}

/** El título, para escribirlo en el marcado. */
export const tituloDe = ({ titulo }: LibroLeido) => esc(titulo);

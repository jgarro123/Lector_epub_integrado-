// Dibujo de «El pez» a partir de la propuesta A de diseño. Las coordenadas
// salen del mapa, nunca de cadenas de texto del EPUB o de una nota.
import { sinMarkdown, type Mapa } from "./core/mapa";
import type { Nota } from "./core/notas";
import { type acomodarFichas, comienzoYFinal, PERFIL, romano } from "./core/espina";
import { colorDeTrazo } from "./tema-libro";

// La cabeza conserva el día y el mes sin sumar cifras al mapa.
const dias = [
  "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once",
  "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis",
  "veintisiete", "veintiocho", "veintinueve", "treinta", "treinta y uno",
];

export function prepararPez(mapa: Mapa, notas: ReadonlyMap<string, Nota>, aqui: number) {
  const capitulos = mapa.capitulos.map(({ desde, hasta, etiqueta }, i) =>
    ({ desde, hasta, etiqueta, romano: romano(i + 1), i }));
  const marcas = mapa.capitulos.flatMap((c, cap) => c.marcas.map(m => {
    const original = notas.get(m.notaId)!;
    const color = m.color && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#edc74b";
    const tipo = m.tipo === "nota_margen" ? "margen" : m.tipo === "nota_capitulo" ? "capitulo" : m.tipo;
    return {
      id: m.notaId, cap, x: m.fraccion, tipo, color, trazo: colorDeTrazo(color),
      estilo: m.estilo === "linea" || m.estilo === "ondulado" ? m.estilo : "fondo",
      cita: original.ancla!.cita, nota: sinMarkdown(original.contenido), original,
    };
  }));
  const cuaderno = mapa.cuaderno.slice(0, 3).map(m => {
    const fecha = new Date(m.creadoEn);
    return {
      iso: m.creadoEn, completa: fecha.toLocaleDateString("es-CO"),
      fecha: dias[fecha.getDate() - 1] + " " + fecha.toLocaleDateString("es-CO", { month: "short" }),
      texto: m.extracto ?? "",
    };
  });
  return { capitulos, marcas, aqui, cuaderno };
}

export type LibroPez = ReturnType<typeof prepararPez>;
export type MarcaPez = LibroPez["marcas"][number];

// El marcado se crea de una vez para no intercalar cálculos de estilo con cientos
// de inserciones. Escapamos también los identificadores procedentes de Drive.
export function esc(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function onda(x1: number, y1: number, x2: number, y2: number, amp = 2, paso = 4) {
  const dx = x2 - x1, dy = y2 - y1, largo = Math.hypot(dx, dy), n = Math.max(2, Math.round(largo / paso));
  const nx = -dy / largo, ny = dx / largo;
  let d = `M${x1},${y1}`;
  for (let k = 1; k <= n; k++) {
    const t = k / n, s = (k % 2 ? 1 : -1) * amp;
    d += ` L${(x1 + dx * t + nx * s).toFixed(1)},${(y1 + dy * t + ny * s).toFixed(1)}`;
  }
  return d;
}

// El libro entero en pequeño, con la vértebra abierta resaltada: para no perder el contexto
export function miniatura(libro: LibroPez, abierto: number, w: number) {
  const h = 16;
  const r = libro.capitulos.map((c) => `<rect x="${c.desde * w}" y="${c.i === abierto ? 2 : 6}" width="${Math.max(1, (c.hasta - c.desde) * w - 1)}" height="${c.i === abierto ? 12 : 4}" fill="${c.i === abierto ? "var(--acento)" : c.desde < libro.aqui ? "var(--tinta)" : "var(--borde)"}"/>`).join("");
  return `<svg width="${w}" height="${h}">${r}</svg>`;
}

export function dibujarPez(libro: LibroPez, W: number, H: number, tel: boolean) {
  const cabezaW = tel ? 150 : 236;
  const x0 = cabezaW + (tel ? 24 : 34), x1 = W - (tel ? 46 : 64);
  const y0 = Math.round(H * 0.53);
  const X = (f: number) => x0 + f * (x1 - x0);
  const xAqui = X(libro.aqui);
  let svg = "", html = "";

  // Espina: firme en lo leído, punteada en lo que falta
  svg += `<line x1="${x0}" y1="${y0}" x2="${xAqui}" y2="${y0}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}" stroke-linecap="round"/>`;
  svg += `<line x1="${xAqui}" y1="${y0}" x2="${x1}" y2="${y0}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 5"/>`;
  // Opérculo: la curva de la cabeza, donde empieza la espina
  const op = tel ? 26 : 40;
  svg += `<path d="M${x0 - 4},${y0 - op} Q${x0 + op * 0.55},${y0} ${x0 - 4},${y0 + op}" fill="none" stroke="var(--tinta)" stroke-width="1.6"/>`;
  // Cola: se abre al final del libro (por leer)
  const cola = tel ? 20 : 30;
  svg += `<path d="M${x1},${y0} L${x1 + cola},${y0 - cola * 0.8} M${x1},${y0} L${x1 + cola},${y0 + cola * 0.8}" stroke="var(--tenue)" stroke-width="1.4" stroke-dasharray="2 4" fill="none"/>`;

  // Vértebras: una muesca en cada frontera y el número del capítulo si cabe
  libro.capitulos.forEach((c, i) => {
    const a = X(c.desde), b = X(c.hasta), leido = c.desde < libro.aqui;
    svg += `<line x1="${a}" y1="${y0 - (tel ? 5 : 7)}" x2="${a}" y2="${y0 + (tel ? 5 : 7)}" stroke="${leido ? "var(--tinta)" : "var(--tenue)"}" stroke-width="1.3" opacity="${leido ? 1 : 0.5}"/>`;
    const ancho = b - a;
    if (ancho > Math.max(tel ? 20 : 24, c.romano.length * 6)) html += `<span class="num" style="left:${(a + b) / 2}px; top:${y0 + (tel ? 7 : 10)}px; opacity:${leido ? 1 : 0.5}">${c.romano}</span>`;
    // zona para abrir la vértebra
    html += `<button class="vertebra-zona" data-abrir="${i}" title="Abrir el capítulo ${c.romano}" style="left:${a}px; width:${ancho}px; top:${y0 - (tel ? 46 : 70)}px; height:${tel ? 92 : 140}px"></button>`;
  });

  // Subrayados: espinas que se apilan en ALETA donde hay muchos juntos
  const ranura = tel ? 3 : 4, base = tel ? 11 : 20, paso = tel ? 3.4 : 6.5, tope = tel ? 38 : 96;
  const pila = new Map<number, number>();
  libro.marcas.filter((m) => m.tipo === "subrayado").forEach((m) => {
    const r = Math.round(X(m.x) / ranura), k = pila.get(r) ?? 0;
    pila.set(r, k + 1);
    const arriba = r % 2 === 0, s = arriba ? -1 : 1;
    const L = Math.min(tope, base + k * paso);
    const xs = r * ranura, xe = xs + L * 0.42, ye = y0 + s * L;
    const ys = y0 + s * (tel ? 2 : 3);
    svg += '<g class="aleta">';
    if (m.estilo === "fondo") svg += `<line x1="${xs}" y1="${ys}" x2="${xe}" y2="${ye}" stroke="${m.color}" stroke-width="${tel ? 2.4 : 3.2}" stroke-linecap="round" opacity=".9"/>`;
    else if (m.estilo === "linea") svg += `<line x1="${xs}" y1="${ys}" x2="${xe}" y2="${ye}" stroke="${m.trazo}" stroke-width="1.3" stroke-linecap="round"/>`;
    else svg += `<path d="${onda(xs, ys, xe, ye, 1.6, 3.2)}" stroke="${m.trazo}" stroke-width="1.2" fill="none"/>`;
    svg += "</g>";
  });

  // Marcadores: cintas que cuelgan de la espina
  libro.marcas.filter((m) => m.tipo === "marcador").forEach((m) => {
    const x = X(m.x), h = tel ? 13 : 18, w = tel ? 5 : 7;
    svg += `<path class="cinta" d="M${x - w / 2},${y0 + 2} h${w} v${h} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>`;
  });

  for (const m of libro.marcas) {
    if (m.tipo === "margen") svg += `<circle cx="${X(m.x)}" cy="${y0}" r="${tel ? 2.6 : 3.4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>`;
  }

  // Fichitas: las notas (subrayado con nota, al margen y marcador con nota), en carriles
  const cw = tel ? 96 : 140, ch = tel ? 32 : 44, sep = tel ? 4 : 6;
  const notas = libro.marcas.filter((m) => (m.tipo === "subrayado" && m.nota) || m.tipo === "margen" || (m.tipo === "marcador" && m.nota));
  const filas = tel || H < 460 ? [[-1, 0], [1, 0]] : [[-1, 0], [1, 0], [-1, 1], [1, 1]]; // [lado, carril]
  const fin = filas.map(() => -1e9);
  const sobran = new Set<number>(); // capítulos con notas sin sitio
  notas.forEach((m, k) => {
    const x = Math.max(x0, Math.min(W - cw - 8, X(m.x) - 10));
    // Primero los carriles interiores. Alternar el lado preferido de cada nota.
    const orden = filas.map((_, i) => k % 2 ? (i % 2 ? i - 1 : i + 1) : i);
    const i = orden.find((i) => fin[i] + sep <= x);
    if (i === undefined) { sobran.add(m.cap); return; }
    fin[i] = x + cw;
    const [lado, carril] = filas[i];
    const dist = (tel ? 52 : 86) + carril * (ch + (tel ? 8 : 12));
    const top = lado < 0 ? y0 - dist - ch : y0 + dist;
    const yAncla = lado < 0 ? top + ch : top;
    const xm = X(m.x);
    const c = m.tipo === "margen" ? "var(--tinta)" : m.tipo === "marcador" ? "var(--acento)" : m.color;
    svg += `<line x1="${xm}" y1="${y0}" x2="${x + 8}" y2="${yAncla}" stroke="${m.tipo === "subrayado" ? m.trazo : c}" stroke-width="1" opacity=".8"/>`;

    const clase = m.tipo === "margen" ? "margen" : m.tipo === "marcador" ? "marcador" : "";
    html += `<button class="fichita ${clase}" data-saltar="${esc(m.id)}" style="left:${x}px; top:${top}px; width:${cw}px; height:${ch}px; --c:${c}">${esc(m.nota)}</button>`;
  });
  // Las que no caben: una ficha apilada «más notas» (sin número) sobre su capítulo, solo si hay sitio
  let finChip = -1e9;
  const chipW = tel ? 58 : 76;
  [...sobran].sort((a, b) => a - b).forEach((ci) => {
    const c = libro.capitulos[ci], x = Math.max(x0, (X(c.desde) + X(c.hasta)) / 2 - chipW / 2);
    if (x < finChip + 6) return;
    finChip = x + chipW;
    const top = y0 - (tel ? 52 : 86) - (filas.length / 2) * (ch + (tel ? 8 : 12)) - (tel ? 22 : 30);
    html += `<button class="fichita apilada" data-abrir="${ci}" style="left:${x}px; top:${Math.max(4, top)}px; width:${chipW}px; height:${tel ? 18 : 22}px">más notas</button>`;
  });

  // Notas de capítulo: pestañas colgadas bajo su vértebra
  libro.marcas.filter((m) => m.tipo === "capitulo").forEach((m) => {
    const c = libro.capitulos[m.cap];
    const ancho = Math.max(tel ? 14 : 18, X(c.hasta) - X(c.desde) - 4);
    html += `<button class="pestana-cap" data-saltar="${esc(m.id)}" title="${esc(m.nota)}" style="left:${(X(c.desde) + X(c.hasta)) / 2}px; top:${H - (tel ? 20 : 30)}px; width:${ancho}px">${ancho > 40 ? esc(m.nota) : "&nbsp;"}</button>`;
    svg += `<line x1="${(X(c.desde) + X(c.hasta)) / 2}" y1="${y0 + (tel ? 18 : 22)}" x2="${(X(c.desde) + X(c.hasta)) / 2}" y2="${H - (tel ? 20 : 30)}" stroke="var(--borde)" stroke-width="1" stroke-dasharray="1 3"/>`;
  });

  // Estás aquí
  svg += `<line x1="${xAqui}" y1="${y0 - (tel ? 14 : 20)}" x2="${xAqui}" y2="${y0 + (tel ? 14 : 20)}" stroke="var(--acento)" stroke-width="2"/>`;
  html += `<span class="aqui" style="left:${xAqui}px; top:${y0 - (tel ? 34 : 46)}px">Estás aquí</span>`;

  // La cabeza: el cuaderno del libro
  const entradas = libro.cuaderno.slice(0, tel ? 2 : 3);
  html += `<div class="cabeza" role="button" tabindex="0" data-cuaderno style="left:${tel ? 12 : 18}px; width:${cabezaW}px; top:${y0}px; transform:translateY(-50%)">
    <small>Cuaderno del libro</small>
    ${entradas.length ? entradas.map((e) => `<p><time datetime="${esc(e.iso)}" title="${esc(e.completa)}">${e.fecha}</time>${esc(e.texto)}</p>`).join("") : `<p style="font-style:italic;color:var(--tenue)">Aquí irá lo que pienses del libro entero.</p>`}
  </div>`;

  if (!libro.marcas.length) html += `<div class="vacio-msg" style="left:${(x0 + x1) / 2}px;width:${x1 - x0}px; top:${y0 - (tel ? 90 : 110)}px">La espina crece con lo que subrayes.<br>Cada marca será una espina.</div>`;

  return `<div class="pez" style="position:absolute;inset:0"><svg aria-hidden="true" width="${W}" height="${H}">${svg}</svg>${html}</div>`;
}

export function contenidoFicha(m: MarcaPez, tel: boolean, completo = false) {
  if (m.tipo === "capitulo") return `<span class="rotulo">Nota del capítulo</span><span class="q">${esc(m.nota)}</span>`;
  if (m.tipo === "marcador") return `<span class="rotulo">Esquina doblada</span>${m.nota ? `<span class="q" style="font-style:normal">${esc(m.nota)}</span>` : ""}`;
  if (m.tipo === "margen") return `<span class="rotulo">Al margen</span><span class="q">${esc(m.nota)}</span>`;
  const limite = tel ? PERFIL.telefono.corte : PERFIL.grande.corte;
  const cita = completo ? esc(m.cita) : comienzoYFinal(m.cita, limite).map(esc).join(' <span class="salto-texto">…</span> ');
  return `<span class="q ${m.estilo}">${cita}</span>${m.nota ? `<span class="n">${esc(m.nota)}</span>` : ""}`;
}


export function trazosCapitulo(plano: ReturnType<typeof acomodarFichas>, marcas: Map<string, MarcaPez>,
  paginas: number, tel: boolean) {
  const { inicio: x0, eje: yE } = plano;
  const x1 = x0 + plano.util;
  const cw = tel ? PERFIL.telefono.ancho : PERFIL.grande.ancho;
  let svg = "";
  svg += `<line x1="${x0 - 30}" y1="${yE}" x2="${x1 + 30}" y2="${yE}" stroke="var(--tinta)" stroke-width="${tel ? 2.6 : 3.4}"/>`;
  for (let p = 0; p <= paginas; p++) {
    const x = x0 + (p / paginas) * (x1 - x0);
    svg += `<line x1="${x}" y1="${yE - 3}" x2="${x}" y2="${yE + 3}" stroke="var(--tenue)" stroke-width="1"/>`;
  }
  // tramos
  plano.tramos.forEach(({ id, y, a, b }) => {
    const m = marcas.get(id)!;
    svg += '<g class="tramo">';
    if (m.estilo === "ondulado") svg += `<path d="${onda(a, y, b, y, 1.3, 3)}" stroke="${m.trazo}" stroke-width="1.3" fill="none"/>`;
    else svg += `<line x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${m.estilo === "fondo" ? m.color : m.trazo}" stroke-width="${m.estilo === "fondo" ? 3.6 : 1.4}" stroke-linecap="round"/>`;
    svg += "</g>";
  });
  // fichas y sus espinas (curvas suaves desde el centro del tramo)
  plano.fichas.forEach((f) => {
    const m = marcas.get(f.id)!;
    const yAncla = f.arriba ? f.top + f.alto : f.top;
    const xa = f.centro, ya = f.origen;
    const xb = f.x + cw / 2;
    const color = m.tipo === "subrayado" ? m.trazo : m.tipo === "marcador" ? "var(--acento)" : "var(--tinta)";
    svg += `<path class="hilo" d="M${xa},${ya} C${xa},${(ya + yAncla) / 2} ${xb},${(ya + yAncla) / 2} ${xb},${yAncla}" stroke="${color}" stroke-width="1" fill="none" opacity=".7"/>`;
    if (m.tipo === "margen") svg += `<circle cx="${xa}" cy="${yE}" r="${tel ? 3 : 4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>`;
    if (m.tipo === "marcador") { const w = tel ? 6 : 8; svg += `<path d="M${xa - w / 2},${yE + 2} h${w} v${w * 2.2} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>`; }
  });
  return `<svg aria-hidden="true" width="${plano.ancho}" height="${plano.alto}">${svg}</svg>`;
}

// Dibujo de «El pez» a partir de la propuesta A de diseño. Las coordenadas
// salen del mapa, nunca de cadenas de texto del EPUB o de una nota.
import { sinMarkdown, type Mapa } from "./core/mapa";
import type { Nota } from "./core/notas";
import { type acomodarFichas, amarre, comienzoYFinal, Hilera, PERFIL, repartirBarras, romano } from "./core/espina";
import type { NombreCorte } from "./core/recorte";
import type { Destino } from "./core/cuadernos";
import { nombreDeMano, simbolo } from "./simbolos-espina";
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
  const delLibro = mapa.capitulos.flatMap((c, cap) => c.marcas.map(m => {
    const original = notas.get(m.notaId)!;
    const color = m.color && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#edc74b";
    const tipo = m.tipo === "nota_margen" ? "margen" : m.tipo === "nota_capitulo" ? "capitulo" : m.tipo;
    return {
      id: m.notaId, cap, x: m.fraccion, tipo, color, trazo: colorDeTrazo(color),
      estilo: m.estilo === "linea" || m.estilo === "ondulado" ? m.estilo : "fondo",
      cita: original.ancla!.cita, nota: sinMarkdown(original.contenido) || m.enCuaderno || "", manuscritas: m.manuscritas, original,
    };
  }));
  // Las del cuaderno que no salen con ningún subrayado, en su lugar del libro.
  const delCuaderno = mapa.cuaderno.flatMap(m => {
    const original = notas.get(m.notaId);
    if (!m.sinPasaje || !original) return [];
    const lugar = m.deCapitulo === undefined ? "libro" as const : "capitulo" as const;
    return [{
      id: m.notaId, cap: m.sinPasaje.capitulo, x: m.sinPasaje.fraccion, tipo: "cuaderno" as const,
      color: "#edc74b", trazo: colorDeTrazo("#edc74b"), estilo: "fondo" as const,
      cita: m.cita ?? "", nota: sinMarkdown(original.contenido),
      manuscritas: m.aMano ? [{ notaId: m.notaId, lugar }] : [], original,
    }];
  });
  const marcas = [...delLibro, ...delCuaderno].sort((a, b) => a.cap - b.cap || a.x - b.x);
  const cuaderno = mapa.cuaderno.filter(m => m.deCapitulo === undefined).slice(0, 3).map(m => {
    const fecha = new Date(m.creadoEn);
    return {
      iso: m.creadoEn, completa: fecha.toLocaleDateString("es-CO"),
      fecha: dias[fecha.getDate() - 1] + " " + fecha.toLocaleDateString("es-CO", { month: "short" }),
      id: m.notaId, texto: m.extracto ?? "", aMano: m.aMano,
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

// El hueco donde LetraAMano pone el recorte de la hoja. El texto queda si la hoja no está aquí.
const letra = (id: string, corte: NombreCorte) =>
  `<span class="a-mano corte-${corte}" data-hoja="${esc(id)}" data-corte="${corte}">Escrita a mano</span>`;

/** Los sitios donde hay algo a mano. Dos notas en el mismo sitio llevan un solo símbolo. */
const lugares = (m: Pick<MarcaPez, "manuscritas">) => [...new Set(m.manuscritas.map(x => x.lugar))];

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

// Del punto de la espina al borde de la ficha: casi una recta que se endereza al llegar. Su
// inclinación depende solo de cuánto se haya apartado la ficha.
function hilo(xa: number, ya: number, xb: number, yb: number) {
  const dy = yb - ya;
  return `M${xa},${ya} C${xa + (xb - xa) * 0.35},${ya + dy * 0.35} ${xa + (xb - xa) * 0.9},${ya + dy * 0.6} ${xb},${yb}`;
}

/** Al acercar crece solo el largo de la espina: la letra se lee igual y caben más fichas. */
export function medidasPez(W: number, tel: boolean, zoom: number) {
  const x0 = (tel ? 150 : 236) + (tel ? 24 : 34), cola = tel ? 46 : 64;
  const util = (W - cola - x0) * zoom;
  return { x0, util, ancho: x0 + util + cola };
}

export function dibujarPez(libro: LibroPez, W: number, H: number, tel: boolean, zoom = 1) {
  const cabezaW = tel ? 150 : 236;
  const { x0, util, ancho: anchoPez } = medidasPez(W, tel, zoom);
  const x1 = x0 + util;
  const y0 = Math.round(H * 0.53);
  const X = (f: number) => x0 + f * (x1 - x0);
  const xAqui = X(libro.aqui);
  let svg = "", html = "";

  // Una barra por nota. Las que llevan ficha se alternan entre sí, para que las fichas también se
  // repartan arriba y abajo. Los marcadores cuelgan siempre.
  const largoBarra = tel ? 23 : 34;
  // Desde la espina hacia fuera, igual arriba y abajo: barra, símbolo, rótulo («Estás aquí» o el
  // número del capítulo) y fichas. Cada cosa tiene su franja, así que ninguna tapa a otra.
  const ladoMano = tel ? 13 : 16, celda = tel ? 26 : 32;
  const rotulo = largoBarra + ladoMano + (tel ? 5 : 6);
  const lejos = tel ? 60 : 86; // donde empiezan las fichas
  // La ficha es para el texto. Lo que solo está escrito a mano lleva su símbolo y nada más.
  const conFicha = (m: MarcaPez) => !!m.nota || (m.tipo === "margen" && !m.manuscritas.length);
  const conBarra = libro.marcas.filter((m) => m.tipo !== "capitulo").sort((a, b) => a.x - b.x);
  // Los símbolos también se alternan entre sí: arriba y abajo cabe el doble.
  const turnos = [0, 0, 0];
  const lados = conBarra.map((m) => m.tipo === "marcador" ? 1 : turnos[conFicha(m) ? 1 : m.manuscritas.length ? 2 : 0]++ % 2 ? 1 : -1);
  // Un capítulo muy subrayado afina las barras antes que invadir a sus vecinos. Un capítulo corto
  // sí puede sobresalir un poco, y nunca bajan de 2 px: cada nota debe seguir viéndose.
  let paso = tel ? 4.4 : 6.4;
  for (const c of libro.capitulos) for (const lado of [1, -1]) {
    const cuantas = conBarra.filter((m, i) => m.cap === c.i && lados[i] === lado).length;
    if (cuantas) paso = Math.max(2, Math.min(paso, (X(c.hasta) - X(c.desde) + 40) / cuantas));
  }
  const reparto = repartirBarras(conBarra.map((m) => X(m.x)), lados, paso, x0, x1);
  const barraDe = new Map(conBarra.map((m, i) => [m, reparto.barras[i]]));
  const grueso = Math.min(tel ? 1.5 : 2, reparto.paso * 0.5); // finas, con aire entre una y otra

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
    if (ancho > Math.max(tel ? 20 : 24, c.romano.length * 6)) html += `<span class="num" style="left:${(a + b) / 2}px; top:${y0 + rotulo}px; opacity:${leido ? 1 : 0.5}">${c.romano}</span>`;
    // zona para abrir la vértebra
    html += `<button class="vertebra-zona" data-abrir="${i}" title="Abrir el capítulo ${c.romano}" style="left:${a}px; width:${ancho}px; top:${y0 - (tel ? 46 : 70)}px; height:${tel ? 92 : 140}px"></button>`;
  });

  // El color puro se perdería en una línea tan fina, y el oscurecido apaga los amarillos: a medias.
  const vivo = (m: MarcaPez) => `color-mix(in oklab, ${m.color} 65%, ${m.trazo})`;
  // Los símbolos, en una hilera a cada lado. Dos que se juntan se apartan lo justo para tocarlos por
  // separado. El que tendría que irse más lejos se queda en una gota pequeña: al acercar, se abre.
  const enGota = new Set<MarcaPez>();
  for (const lado of [1, -1]) {
    const hilera = new Hilera(celda, 0, x0 - celda / 2, anchoPez - 8);
    const puestos: { m: MarcaPez; lugar: Destino; x: number }[] = [];
    conBarra.forEach((m) => {
      const barra = barraDe.get(m)!;
      if (barra.lado !== lado) return;
      lugares(m).forEach((lugar) => {
        if (hilera.probar(barra.x - celda / 2).desvio > celda * 1.05) { enGota.add(m); return; }
        hilera.poner(barra.x - celda / 2);
        puestos.push({ m, lugar, x: barra.x });
      });
    });
    const dentro = 8, alto = lejos - largoBarra + dentro;
    const top = lado < 0 ? y0 - lejos : y0 + largoBarra - dentro;
    hilera.posiciones().forEach((x, i) => {
      const { m, lugar, x: xBarra } = puestos[i], centro = x + celda / 2;
      // Si se apartó, un trazo corto lo une a su barra.
      if (Math.abs(centro - xBarra) > 3) svg += `<path class="tallo" d="M${xBarra},${y0 + lado * (largoBarra - 1)} L${centro},${y0 + lado * (largoBarra + 6)}" stroke="var(--tinta)" stroke-width="1" fill="none"/>`;
      html += `<button class="simbolo ${lado > 0 ? "abajo" : ""}" data-saltar="${esc(m.id)}" data-mano="${lugar}" aria-label="${esc(nombreDeMano(lugar, m.cita))}" style="left:${x}px; top:${top}px; width:${celda}px; height:${alto}px">${simbolo(lugar)}</button>`;
    });
  }
  const barras = conBarra.map((m) => {
    const { x, lado } = barraDe.get(m)!;
    const gota = enGota.has(m) ? `<circle class="gota" cx="${x}" cy="${y0 + lado * largoBarra}" r="${tel ? 2 : 2.8}" fill="var(--tinta)"/>` : "";
    if (m.tipo === "marcador") { // una cinta que cuelga de la espina
      const w = grueso + (tel ? 2 : 3), h = largoBarra - 1;
      return `<path class="cinta" d="M${x - w / 2},${y0 + 1} h${w} v${h} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>` + gota;
    }
    // Una entrada de cuaderno sin subrayado no señala palabras, sino un lugar: como la nota al margen.
    const margen = m.tipo === "margen" || m.tipo === "cuaderno";
    return `<line class="barra-nota" x1="${x}" y1="${y0 + lado * (tel ? 2 : 3)}" x2="${x}" y2="${y0 + lado * largoBarra}" stroke="${margen ? "var(--tinta)" : vivo(m)}" stroke-width="${grueso}" stroke-linecap="round"/>` +
      (margen ? `<circle cx="${x}" cy="${y0}" r="${tel ? 2.6 : 3.4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>` : "") + gota;
  }).join("");

  // Fichitas: las notas (subrayado con nota, al margen y marcador con nota), en carriles
  const carriles = tel || H < 460 ? 1 : 2; // por lado
  const entre = tel ? 8 : 12, sep = tel ? 4 : 6;
  // Al acercar, la ficha crece hacia el alto que sobra y deja leer más de la nota.
  const cerca = Math.min(1, (zoom - 1) / 3);
  const libre = (Math.min(y0 - (tel ? 26 : 40), H - y0 - (tel ? 26 : 40)) - lejos) / carriles - entre;
  const crecer = (de: number, a: number) => Math.round(de + (Math.max(de, a) - de) * cerca);
  const cw = crecer(tel ? 96 : 140, tel ? 168 : 210), ch = crecer(tel ? 32 : 44, Math.min(libre, tel ? 92 : 120));
  const cuerpo = crecer(tel ? 105 : 120, tel ? 125 : 135) / 10;
  const notas = conBarra.filter(conFicha);
  const filas = Array.from({ length: carriles * 2 }, (_, i) => ({
    lado: i % 2 ? 1 : -1, carril: i >> 1, notas: [] as MarcaPez[],
    hilera: new Hilera(cw, sep, x0, anchoPez - 8),
  }));
  const sobran = new Set<number>(); // capítulos con notas sin sitio
  notas.forEach((m) => {
    const barra = barraDe.get(m)!;
    const ideal = barra.x - cw / 2;
    // El carril donde menos se aparta, del mismo lado que su barra. Solo si ya no cabe ahí cruza
    // al otro: así, al acercar, las fichas tampoco saltan de un lado a otro.
    let mejor = filas[0], menor = Infinity;
    for (const f of filas) {
      const { desvio } = f.hilera.probar(ideal);
      // Más lejos, la línea ya no dejaría claro de qué pasaje es.
      if (desvio > cw * 1.25) continue;
      const coste = desvio + f.carril * 24 + (f.lado === barra.lado ? 0 : cw * 2);
      if (coste < menor) { menor = coste; mejor = f; }
    }
    if (menor === Infinity) { sobran.add(m.cap); return; }
    mejor.hilera.poner(ideal);
    mejor.notas.push(m);
  });
  filas.forEach(({ lado, carril, hilera, notas }) => hilera.posiciones().forEach((x, i) => {
    const m = notas[i];
    const dist = lejos + carril * (ch + entre);
    const top = lado < 0 ? y0 - dist - ch : y0 + dist;
    const yAncla = lado < 0 ? top + ch : top;
    // El hilo sale de la punta de la barra. Si la ficha tuvo que cruzar de lado, sale de la espina.
    const barra = barraDe.get(m)!;
    const xm = barra.x, ym = barra.lado === lado ? y0 + lado * largoBarra : y0;
    const c = m.tipo === "margen" || m.tipo === "cuaderno" ? "var(--tinta)" : m.tipo === "marcador" ? "var(--acento)" : m.color;
    svg += `<path class="hilo-nota" d="${hilo(xm, ym, amarre(xm, x, cw, 8), yAncla)}" stroke="${m.tipo === "subrayado" ? m.trazo : c}" stroke-width="1" fill="none" opacity=".8"/>`;

    const clase = m.tipo === "margen" || m.tipo === "cuaderno" ? "margen" : m.tipo === "marcador" ? "marcador" : "";
    html += `<button class="fichita ${clase}" data-saltar="${esc(m.id)}" style="left:${x}px; top:${top}px; width:${cw}px; height:${ch}px; font-size:${cuerpo}px; --c:${c}">${esc(m.nota)}</button>`;
  }));
  svg += barras; // sobre los hilos, para que cada barra se vea entera
  // Las que no caben: una ficha apilada «más notas» (sin número) sobre su capítulo, solo si hay sitio
  let finChip = -1e9;
  const chipW = tel ? 58 : 76;
  [...sobran].sort((a, b) => a - b).forEach((ci) => {
    const c = libro.capitulos[ci], x = Math.max(x0, (X(c.desde) + X(c.hasta)) / 2 - chipW / 2);
    if (x < finChip + 6) return;
    finChip = x + chipW;
    const top = y0 - lejos - carriles * (ch + entre) - (tel ? 22 : 30);
    html += `<button class="fichita apilada" data-abrir="${ci}" style="left:${x}px; top:${Math.max(4, top)}px; width:${chipW}px; height:${tel ? 18 : 22}px">más notas</button>`;
  });

  // Notas de capítulo: pestañas colgadas bajo su vértebra
  let finPestana = -Infinity;
  libro.marcas.filter((m) => m.tipo === "capitulo").forEach((m) => {
    const c = libro.capitulos[m.cap], centro = (X(c.desde) + X(c.hasta)) / 2, aTinta = m.manuscritas.length > 0;
    // Con símbolo nunca es más estrecha que él, aunque el capítulo sí lo sea. Si pisa a la anterior, se corre.
    const ancho = Math.min(tel ? 90 : 150, Math.max(aTinta ? celda : tel ? 14 : 18, X(c.hasta) - X(c.desde) - 4));
    const x = Math.max(centro, finPestana + 2 + ancho / 2);
    finPestana = x + ancho / 2;
    const texto = esc(m.nota), nombre = aTinta ? esc(nombreDeMano("capitulo", m.nota)) : texto;
    const cabe = ancho > (aTinta ? 60 : 40) && texto ? `<span>${texto}</span>` : "";
    html += `<button class="pestana-cap${aTinta ? " a-tinta" : ""}" data-saltar="${esc(m.id)}" aria-label="${nombre}" title="${texto}" style="left:${x}px; top:${H - (tel ? 20 : 30)}px; width:${ancho}px">${aTinta ? simbolo("capitulo") : ""}${cabe || (aTinta ? "" : "&nbsp;")}</button>`;
    svg += `<path d="M${centro},${y0 + rotulo + (tel ? 12 : 14)} L${x},${H - (tel ? 20 : 30)}" stroke="var(--borde)" stroke-width="1" stroke-dasharray="1 3" fill="none"/>`;
  });

  // Estás aquí
  svg += `<line x1="${xAqui}" y1="${y0 - (tel ? 14 : 20)}" x2="${xAqui}" y2="${y0 + (tel ? 14 : 20)}" stroke="var(--acento)" stroke-width="2"/>`;
  html += `<span class="aqui" style="left:${xAqui}px; top:${y0 - rotulo - (tel ? 15 : 19)}px">Estás aquí</span>`;

  // La cabeza: el cuaderno del libro
  const entradas = libro.cuaderno.slice(0, tel ? 2 : 3);
  html += `<div class="cabeza" role="button" tabindex="0" data-cuaderno style="left:${tel ? 12 : 18}px; width:${cabezaW}px; top:${y0}px; transform:translateY(-50%)">
    <small>Cuaderno del libro</small>
    ${entradas.length ? entradas.map((e) => `<p><time datetime="${esc(e.iso)}" title="${esc(e.completa)}">${e.fecha}</time>${e.aMano ? simbolo("libro", nombreDeMano("libro")) : ""}${esc(e.texto)}</p>`).join("") : `<p style="font-style:italic;color:var(--tenue)">Aquí irá lo que pienses del libro entero.</p>`}
  </div>`;

  if (!libro.marcas.length) html += `<div class="vacio-msg" style="left:${(x0 + x1) / 2}px;width:${x1 - x0}px; top:${y0 - (tel ? 90 : 110)}px">La espina crece con lo que subrayes.<br>Cada nota será una barra.</div>`;

  return `<div class="pez" style="position:relative;width:${anchoPez}px;height:${H}px"><svg aria-hidden="true" width="${anchoPez}" height="${H}">${svg}</svg>${html}</div>`;
}

/** `corte`: «ficha» resume; «leer» y «hoja» llevan la cita completa y todas las páginas a mano. */
export function contenidoFicha(m: MarcaPez, tel: boolean, corte: "ficha" | "leer" | "hoja" = "ficha") {
  const completo = corte !== "ficha";
  const hoja = m.manuscritas.map(({ notaId }) => letra(notaId, corte)).join("");
  const q = m.nota && `<span class="q">${esc(m.nota)}</span>`;
  if (m.tipo === "capitulo") return `<span class="rotulo">Nota del capítulo</span>${q}${hoja}`;
  if (m.tipo === "marcador") return `<span class="rotulo">Esquina doblada</span>${q}${hoja}`;
  if (m.tipo === "margen") return `<span class="rotulo">Al margen</span>${q}${hoja}`;
  if (m.tipo === "cuaderno") {
    const cita = m.cita && `<span class="cita-suelta">${esc(completo ? m.cita : comienzoYFinal(m.cita, PERFIL.telefono.corte).join(" … "))}</span>`;
    return `<span class="rotulo">Cuaderno del ${m.original.capituloCfi ? "capítulo" : "libro"}</span>${cita}${q}${hoja}`;
  }
  const limite = tel ? PERFIL.telefono.corte : PERFIL.grande.corte;
  const cita = completo ? esc(m.cita) : comienzoYFinal(m.cita, limite).map(esc).join(' <span class="salto-texto">…</span> ');
  return `<span class="q ${m.estilo}">${cita}</span>${m.nota ? `<span class="n">${esc(m.nota)}</span>` : ""}${hoja}`;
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
    const xb = amarre(xa, f.x, cw, PERFIL.amarre);
    const color = m.tipo === "subrayado" ? m.trazo : m.tipo === "marcador" ? "var(--acento)" : "var(--tinta)";
    svg += `<path class="hilo" d="${hilo(xa, ya, xb, yAncla)}" stroke="${color}" stroke-width="1" fill="none" opacity=".7"/>`;
    if (m.tipo === "margen" || m.tipo === "cuaderno") svg += `<circle cx="${xa}" cy="${yE}" r="${tel ? 3 : 4}" fill="var(--papel)" stroke="var(--tinta)" stroke-width="1.4"/>`;
    if (m.tipo === "marcador") { const w = tel ? 6 : 8; svg += `<path d="M${xa - w / 2},${yE + 2} h${w} v${w * 2.2} l${-w / 2},${-w * 0.7} l${-w / 2},${w * 0.7} Z" fill="var(--acento)"/>`; }
  });
  return `<svg aria-hidden="true" width="${plano.ancho}" height="${plano.alto}">${svg}</svg>`;
}

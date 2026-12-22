// Base común de los prototipos de la espina de pescado (encargo de diseño 001).
// - DATOS: un libro realista y denso (24 capítulos desiguales, ~300 subrayados, 40 notas,
//   15 marcadores, 8 entradas de cuaderno), con un generador con semilla: siempre sale igual.
// - montar(): el marco de dispositivos (teléfono horizontal y vertical, tablet, PC), los estados
//   (normal, capítulo abierto, libro sin marcas), claro/oscuro y el salto «← Volver a donde ibas».
// Cada dirección solo aporta su función dibujar().

// ---------------------------------------------------------------------------------------------
// Utilidades
let semilla = 20261218;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const ROMANOS = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII","XIII","XIV","XV","XVI","XVII","XVIII","XIX","XX","XXI","XXII","XXIII","XXIV"];
const PALETA = ["#f2c94c", "#8fcf7a", "#7fb8e6", "#f19a8e", "#bb9be6"];
const EXTRA = ["#e39a4f", "#6cc3b5"]; // colores sueltos del selector amplio, poco usados

// ---------------------------------------------------------------------------------------------
// El libro de prueba. Las citas son del Quijote (dominio público); las notas, inventadas.
const CITAS = [
  "En un lugar de la Mancha, de cuyo nombre no quiero acordarme",
  "rocín flaco y galgo corredor",
  "del poco dormir y del mucho leer, se le secó el celebro",
  "La libertad, Sancho, es uno de los más preciosos dones que a los hombres dieron los cielos",
  "cada uno es hijo de sus obras",
  "no hay libro tan malo que no tenga algo bueno",
  "la pluma es lengua del alma",
  "Llaneza, muchacho, no te encumbres, que toda afectación es mala",
  "el que lee mucho y anda mucho, ve mucho y sabe mucho",
  "Dime con quién andas, decirte he quién eres",
  "la verdad adelgaza y no quiebra, y siempre anda sobre la mentira como el aceite sobre el agua",
  "Desnudo nací, desnudo me hallo: ni pierdo ni gano",
  "Cada uno es como Dios le hizo, y aun peor muchas veces",
  "El retirarse no es huir",
  "Donde una puerta se cierra, otra se abre",
  "Al buen callar llaman Sancho",
  "aquellos que allí se parecen no son gigantes, sino molinos de viento",
  "la sangre se hereda y la virtud se aquista",
  "todas las cosas tienen remedio, si no es la muerte",
  "se daba a leer libros de caballerías con tanta afición y gusto",
  "seco de carnes, enjuto de rostro, gran madrugador y amigo de la caza",
  "Es, pues, de saber que este sobredicho hidalgo, los ratos que estaba ocioso",
  "se le pasaban las noches leyendo de claro en claro, y los días de turbio en turbio",
  "vino a perder el juicio",
];
const NOTAS = [
  "Esto lo decía mi abuelo, casi igual.",
  "¿Ironía o lo dice en serio?",
  "Releer cuando termine el libro.",
  "La mejor frase del capítulo.",
  "Aquí cambia todo.",
  "Sancho tiene más razón que él.",
  "Me hizo reír en el bus.",
  "Comparar con el capítulo IV.",
  "No estoy de acuerdo, pero qué bien escrito.",
  "Esto es el libro entero en una línea.",
  "Leer en voz alta.",
  "Mandárselo a Laura.",
  "Primera vez que duda de sí mismo.",
  "Cervantes se ríe de sus lectores, o sea de mí.",
];
const CUADERNO = [
  ["14 feb.", "Empecé. Me sorprende lo moderno que suena."],
  ["2 mar.", "Leo despacio: cada capítulo pide una pausa."],
  ["19 mar.", "Ya no sé quién está más loco, él o el mundo."],
  ["4 abr.", "Sancho se volvió mi personaje favorito sin darme cuenta."],
  ["23 abr.", "Día del libro. Lo leí en el parque."],
  ["11 may.", "Lo dejé un mes. Volver fue como volver a casa."],
  ["30 jun.", "Subrayo menos y pienso más. ¿Será bueno?"],
  ["8 ago.", "Me falta poco para la mitad de la segunda parte."],
];

// 24 capítulos de largos desiguales (en páginas)
const PAGINAS = [14, 22, 9, 31, 18, 12, 40, 16, 8, 25, 19, 33, 11, 27, 15, 21, 36, 10, 24, 17, 29, 13, 20, 26];
// subrayados por capítulo: muy desigual (40 en algunos, 0 en otros); después de «estás aquí», nada
const SUBRAYADOS = [12, 18, 4, 40, 9, 0, 40, 11, 2, 30, 15, 36, 0, 22, 7, 19, 14];
const AQUI = 0.705;

function construirLibro() {
  semilla = 20261218;
  const total = PAGINAS.reduce((a, b) => a + b, 0);
  let acum = 0;
  const capitulos = PAGINAS.map((p, i) => {
    const c = { i, romano: ROMANOS[i], paginas: p, desde: acum / total, hasta: (acum + p) / total };
    acum += p;
    return c;
  });
  const marcas = [];
  let id = 0;
  const enCap = (c, f) => c.desde + (c.hasta - c.desde) * f;
  const fecha = () => `${1 + Math.floor(azar() * 28)} ${elegir(["feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago."])}`;
  const estilo = () => { const r = azar(); return r < 0.72 ? "fondo" : r < 0.9 ? "linea" : "ondulado"; };
  const color = () => (azar() < 0.07 ? elegir(EXTRA) : PALETA[Math.floor(Math.pow(azar(), 1.6) * 5)]);

  // Subrayados: la gente subraya a ráfagas. Cada capítulo tiene 1–4 focos y los subrayados se agrupan.
  SUBRAYADOS.forEach((n, ci) => {
    const c = capitulos[ci];
    const focos = Array.from({ length: 1 + Math.floor(azar() * 4) }, () => 0.08 + azar() * 0.84);
    for (let k = 0; k < n; k++) {
      let f = elegir(focos) + (azar() - 0.5) * 0.22;
      f = Math.min(0.99, Math.max(0.01, f));
      const x = enCap(c, f);
      if (x > AQUI) continue;
      // Subrayados de largo realista: de una frase a media página (Juan subraya pasajes largos)
      const r = azar(), frases = r < 0.25 ? 1 : r < 0.6 ? 2 : r < 0.85 ? 3 : 4 + Math.floor(azar() * 3);
      const cita = Array.from({ length: frases }, () => elegir(CITAS)).join(azar() < 0.5 ? ", " : ". ");
      // dónde termina: unos 1.800 caracteres por página
      const fin = Math.min(c.hasta, x + (cita.length / (c.paginas * 1800)) * (c.hasta - c.desde) * 1.0);
      marcas.push({ id: id++, tipo: "subrayado", cap: ci, x, fin, color: color(), estilo: estilo(), cita, fecha: fecha() });
    }
  });
  // 26 de esos subrayados llevan nota (más probable en los capítulos densos)
  const subr = marcas.filter((m) => m.tipo === "subrayado");
  for (let k = 0; k < 26; k++) {
    const m = subr[Math.floor(azar() * subr.length)];
    if (m.nota) { k--; continue; }
    m.nota = elegir(NOTAS);
  }
  // 8 notas al margen (sin cita, en un punto)
  [0, 3, 3, 6, 9, 11, 13, 15].forEach((ci) => marcas.push({ id: id++, tipo: "margen", cap: ci, x: enCap(capitulos[ci], 0.15 + azar() * 0.7), nota: elegir(NOTAS), fecha: fecha() }));
  // 6 notas de capítulo (de la vértebra entera)
  [0, 3, 6, 9, 11, 15].forEach((ci) => marcas.push({ id: id++, tipo: "capitulo", cap: ci, x: capitulos[ci].desde, nota: elegir(["De qué va: la locura como forma de libertad.", "El capítulo más triste hasta ahora.", "Aquí aparece Sancho. Todo cambia.", "Capítulo de transición, pero con dos joyas.", "Lo leí dos veces seguidas.", "Molinos. Ya entiendo por qué es famoso."]), fecha: fecha() }));
  // 15 marcadores: 9 sin nota, 6 con nota (algunos en capítulos sin subrayados)
  [0.03, 0.09, 0.15, 0.2, 0.24, 0.31, 0.36, 0.41, 0.46, 0.5, 0.53, 0.58, 0.62, 0.66, 0.7].forEach((x, k) => {
    const ci = capitulos.findIndex((c) => x >= c.desde && x < c.hasta);
    marcas.push({ id: id++, tipo: "marcador", cap: ci, x, nota: k % 5 === 1 || k % 5 === 3 ? elegir(["Volver aquí.", "Aquí lo dejé en el viaje.", "Página para Laura.", "Buscar la cita completa."]) : null, fecha: fecha() });
  });
  marcas.sort((a, b) => a.x - b.x);
  return {
    titulo: "Don Quijote de la Mancha",
    autor: "Miguel de Cervantes",
    capitulos,
    marcas,
    cuaderno: CUADERNO.map(([f, t]) => ({ fecha: f, texto: t })),
    aqui: AQUI,
  };
}
const LIBRO = construirLibro();
// El mismo libro recién empezado, sin marcas
const LIBRO_VACIO = { ...LIBRO, marcas: [], cuaderno: [], aqui: 0.06 };
// El capítulo denso que se abre en el estado «capítulo abierto»
const CAP_DENSO = 6; // el VII: 40 subrayados

// ---------------------------------------------------------------------------------------------
// Ayudas de dibujo compartidas
const DISPOSITIVOS = {
  telefono: { nombre: "Teléfono horizontal", w: 844, h: 390 },
  tablet: { nombre: "Tablet", w: 1280, h: 800 },
  pc: { nombre: "PC", w: 1440, h: 860 },
  vertical: { nombre: "Teléfono vertical", w: 390, h: 844 },
};

/** Reparte elementos en carriles para que no se monten. items: [{x, ancho}] → índice de carril o -1. */
function carriles(items, n, separacion = 6) {
  const fin = Array(n).fill(-1e9);
  return items.map((it) => {
    let c = fin.findIndex((f) => f + separacion <= it.x);
    if (c < 0) return -1;
    fin[c] = it.x + it.ancho;
    return c;
  });
}

/** Trazo de una marca de LÍNEA u ONDULADO, oscurecido de día para que se vea (como trazoLegible en la app). */
function trazo(color, modo) {
  return modo === "claro" ? `color-mix(in oklab, ${color} 62%, #262422)` : color;
}

/** Camino ondulado entre dos puntos (para el estilo «ondulado»). */
function onda(x1, y1, x2, y2, amp = 2, paso = 4) {
  const dx = x2 - x1, dy = y2 - y1, largo = Math.hypot(dx, dy), n = Math.max(2, Math.round(largo / paso));
  const nx = -dy / largo, ny = dx / largo;
  let d = `M${x1},${y1}`;
  for (let k = 1; k <= n; k++) {
    const t = k / n, s = (k % 2 ? 1 : -1) * amp;
    d += ` L${(x1 + dx * t + nx * s).toFixed(1)},${(y1 + dy * t + ny * s).toFixed(1)}`;
  }
  return d;
}

const ASTERISCO = `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true"><path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/></svg>`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------------------------------------------------------------------------------------------
// Montaje del prototipo
/** El aviso del salto: «Saltaste… ← Volver a donde ibas». */
function mostrarSalto(cap) {
  const s = document.querySelector("#salto");
  s.innerHTML = `<span>Saltaste al capítulo ${ROMANOS[cap]}: la nota se abre ahí. Saltar no cuenta como leer.</span><button>← Volver a donde ibas</button>`;
  s.hidden = false;
  s.querySelector("button").onclick = () => (s.hidden = true);
}

function montar(cfg) {
  const estado = { dispositivo: "tablet", vista: "normal", modo: "claro", cap: CAP_DENSO };
  document.body.innerHTML = `
  <div class="escena" id="escena">
    <header class="explica">
      <div><p class="sobre">Espina de pescado · dirección ${cfg.letra}</p><h1>${cfg.nombre}</h1><p class="lema">${cfg.lema}</p></div>
      <dl class="balance"><dt>Gana</dt><dd>${cfg.gana}</dd><dt>Cuesta</dt><dd>${cfg.cuesta}</dd><dt>Densidad</dt><dd>${cfg.densidad}</dd></dl>
    </header>
    <nav class="mandos">
      <div class="grupo" data-grupo="dispositivo">${Object.entries(DISPOSITIVOS).map(([k, d]) => `<button data-dispositivo="${k}">${d.nombre}</button>`).join("")}</div>
      <div class="grupo" data-grupo="vista"><button data-vista="normal">Normal</button><button data-vista="abierto">Capítulo denso abierto</button><button data-vista="vacio">Libro sin marcas</button></div>
      <div class="grupo"><button data-modo="claro">Claro</button><button data-modo="oscuro">Oscuro</button></div>
      <span class="otras">Otras: ${["a-pez", "b-canto", "c-lamina"].map((f) => `<a href="${f}.html">${f.slice(2)}</a>`).join(" · ")}</span>
    </nav>
    <div class="mesa" id="mesa"><div class="marco" id="marco"></div></div>
  </div>`;

  const marco = document.getElementById("marco");
  const mesa = document.getElementById("mesa");

  function pintar() {
    const escena = document.getElementById("escena");
    escena.dataset.modo = estado.modo;
    document.querySelectorAll("[data-dispositivo]").forEach((b) => b.classList.toggle("activo", b.dataset.dispositivo === estado.dispositivo));
    document.querySelectorAll("[data-vista]").forEach((b) => b.classList.toggle("activo", b.dataset.vista === estado.vista));
    document.querySelectorAll("[data-modo]").forEach((b) => b.classList.toggle("activo", b.dataset.modo === estado.modo));

    const d = DISPOSITIVOS[estado.dispositivo];
    const vertical = estado.dispositivo === "vertical";
    // En vertical se dibuja la espina horizontal del teléfono y se gira 90°.
    const W = vertical ? 844 : d.w, H = vertical ? 390 : d.h;
    const libro = estado.vista === "vacio" ? LIBRO_VACIO : LIBRO;
    const abierto = estado.vista === "abierto" ? estado.cap : null;
    const tel = W < 900;

    marco.style.width = d.w + "px";
    marco.style.height = d.h + "px";
    marco.className = "marco" + (vertical ? " es-vertical" : "") + (tel ? " es-telefono" : "");
    marco.innerHTML = `<div class="pantalla" style="width:${W}px;height:${H}px">
      <div class="barra-espina">
        <button class="volver-cajon">‹ Cajón</button>
        <i class="titulo">${esc(libro.titulo)}</i>
        ${abierto !== null ? `<button class="volver-libro">← Todo el libro</button>` : ""}
        <span class="interruptor"><span>Lista</span><span class="activo">Espina</span></span>
      </div>
      <div class="lienzo" id="lienzo"></div>
      <div class="salto" id="salto" hidden></div>
    </div>
    ${vertical ? `<div class="girar"><span class="telefono-ico"></span><b>Gira el teléfono</b><span>la espina se lee a lo largo</span></div>` : ""}`;

    const lienzo = marco.querySelector("#lienzo");
    const altoBarra = tel ? 34 : 42;
    cfg.dibujar(lienzo, libro, { W, H: H - altoBarra, abierto, modo: estado.modo, tel, vacio: estado.vista === "vacio" });

    // Escala el marco para que quepa en la mesa
    const anchoMesa = mesa.clientWidth - 40;
    const escala = Math.min(1, anchoMesa / d.w);
    marco.style.transform = `scale(${escala})`;
    mesa.style.height = d.h * escala + 40 + "px";

    // Interacciones: abrir una vértebra y saltar desde una fichita
    marco.querySelectorAll("[data-abrir]").forEach((el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      estado.vista = "abierto"; estado.cap = +el.dataset.abrir; pintar();
    }));
    marco.querySelector(".volver-libro")?.addEventListener("click", () => { estado.vista = "normal"; pintar(); });
    marco.querySelectorAll("[data-saltar]").forEach((el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      mostrarSalto(+el.dataset.cap);
    }));
  }

  document.querySelectorAll("[data-dispositivo]").forEach((b) => (b.onclick = () => { estado.dispositivo = b.dataset.dispositivo; pintar(); }));
  document.querySelectorAll("[data-vista]").forEach((b) => (b.onclick = () => { estado.vista = b.dataset.vista; estado.cap = CAP_DENSO; pintar(); }));
  document.querySelectorAll("[data-modo]").forEach((b) => (b.onclick = () => { estado.modo = b.dataset.modo; pintar(); }));
  addEventListener("resize", pintar);
  document.fonts.ready.then(pintar);
  pintar();
}

// Libros, portadas, notas y letra INVENTADOS para el prototipo. Nada de esto es de Juan ni de libros reales.
import type { DiaDeLectura } from "../../../app/src/core/modelo";
import type { Nota } from "../../../app/src/core/notas";
import type { Anterior, LibroLeido } from "./tiempo";

export const HOY = new Date(2026, 11, 24, 21, 30);
export interface Caso { libros: LibroLeido[]; lecturas: DiaDeLectura[]; notas: Nota[]; anteriores: Anterior[]; tinta: Set<string>; avance: Map<string, number> }

let semilla = 1;
const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
const uno = <T>(lista: readonly T[]) => lista[Math.floor(azar() * lista.length)];

const AUTORES = ["Elvira Santamaría", "Tomás Urrego", "Inés Caballero", "Bruno Olarte", "Amalia Reyes", "Julián Ferro", "Clara Montes", "Hugo Lasprilla", "Nora Quiñones", "Darío Peñalosa", "Marta Olivares", "Simón Aldana"];
const PRINCIPIO = ["La casa", "El faro", "Los inviernos", "El oficio", "Cartas", "La sombra", "Un mapa", "Las horas", "El río", "La orilla", "Los nombres", "El jardín"];
const FINAL = ["de sal", "sin dueño", "del norte", "que no vuelve", "de Aurelia", "en la niebla"];
const CITAS = ["Nadie se va del todo del lugar donde aprendió a leer.", "La lluvia llevaba tres días contando la misma historia.",
  "Había en la mesa dos platos y una sola silla, y eso lo explicaba casi todo.", "Uno recuerda las cosas en el orden en que le hicieron falta.",
  "El mar no tiene memoria; por eso lo escuchamos.", "Mi madre doblaba las cartas en cuatro, como si así pesaran menos lo que decían.",
  "No era valentía: era que ya había tenido todo el miedo que cabe en una noche.", "Los pueblos pequeños guardan los secretos en voz alta.",
  "Para volver hace falta haber llegado antes a alguna parte.", "La paciencia, dijo el relojero, es una forma de puntería.",
  "Se quedó mirando la puerta el tiempo que tarda una casa en volverse otra.", "Hay libros que esperan a que uno tenga la edad de su tristeza."];
const TEXTOS = ["Esto me lo decía mi abuela, casi igual.", "Aquí cambia todo el libro.", "Volver a esta página con calma.", "¿Y si el narrador miente?",
  "Se parece al comienzo de Los inviernos de Aurelia.", "Leerlo en voz alta.", "Me hizo pensar en la casa de Santa Elena.", "No estoy de acuerdo, pero lo dice muy bien."];
const COLORES = ["#edc74b", "#f09a8f", "#8fbfe6", "#9ad08a", "#c3a4e8"];
const TONOS = ["#7d3b2e", "#2f4b66", "#2c5248", "#574763", "#8a6a2c", "#3e3a36", "#9a4f3b", "#40607a", "#5f6f3f", "#6d3b4a", "#27405a", "#a0722a"];

function portada(titulo: string, autor: string, color: string, i: number) {
  const claro = "#f0e6d0", formas = [
    `<circle cx="80" cy="150" r="46" fill="${claro}" opacity=".9"/><circle cx="96" cy="140" r="46" fill="${color}"/>`,
    `<path d="M0 190L45 120L80 165L112 105L160 185V240H0Z" fill="${claro}" opacity=".85"/><circle cx="118" cy="84" r="13" fill="#e3b04b"/>`,
    Array.from({ length: 7 }, (_, k) => `<path d="M0 ${118 + k * 15}q20 -12 40 0t40 0t40 0t40 0" stroke="${claro}" stroke-width="3" fill="none"/>`).join(""),
    `<path d="M52 205V128l28 -26l28 26v77Z" fill="${claro}"/><rect x="73" y="160" width="15" height="45" fill="${color}"/>`,
    Array.from({ length: 5 }, (_, k) => `<rect x="${24 + k * 24}" y="${190 - (k * 37 % 60) - 30}" width="14" height="${(k * 37 % 60) + 44}" fill="${claro}" opacity="${0.6 + k * 0.08}"/>`).join(""),
    `<path d="M80 205V120M80 150q-30 -6 -34 -36q32 2 34 36M80 135q28 -8 32 -36q-30 4 -32 36" stroke="${claro}" stroke-width="4" fill="none"/>`,
  ];
  const palabras = titulo.split(" "), lineas: string[] = [];
  for (const p of palabras) if (lineas.length && (lineas.at(-1) + " " + p).length < 12) lineas[lineas.length - 1] += " " + p; else lineas.push(p);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240" viewBox="0 0 160 240"><rect width="160" height="240" fill="${color}"/>${formas[i % formas.length]}` +
    lineas.map((l, k) => `<text x="14" y="${34 + k * 23}" font-family="Georgia,serif" font-size="21" fill="${claro}">${l}</text>`).join("") +
    `<text x="14" y="229" font-family="Georgia,serif" font-size="10" fill="${claro}" opacity=".9">${autor}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

let cuantos = 0;
function libro(titulo: string, extra: Partial<LibroLeido> & { sinPortada?: boolean } = {}): LibroLeido {
  const i = cuantos++, autor = extra.autor ?? AUTORES[i % AUTORES.length], color = TONOS[i * 5 % TONOS.length];
  const { sinPortada, ...resto } = extra;
  return { id: "libro" + i, titulo, autor, color, ...(!sinPortada && { portada: portada(titulo, autor, color, i) }), ...resto };
}

const texto = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dia = (d: string, mas = 0) => { const [a, m, x] = d.split("-").map(Number); return new Date(a, m - 1, x + mas); };

class Cuaderno {
  caso: Caso = { libros: [], lecturas: [], notas: [], anteriores: [], tinta: new Set(), avance: new Map() };
  private n = 0;

  /** Lee un libro de un día a otro: `cada`, qué parte de los días se abre; `notas`, cuántas por día. */
  leer(l: LibroLeido, desde: string, hasta: string, { cada = 0.7, notas = 0.8, de = 0, a = 1 } = {}) {
    if (!this.caso.libros.includes(l)) this.caso.libros.push(l);
    const dias: Date[] = [];
    for (let d = dia(desde); d <= dia(hasta); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) dias.push(d);
    dias.forEach((d, i) => {
      if (i && i < dias.length - 1 && azar() > cada) return;
      const f1 = de + (a - de) * i / dias.length, f2 = de + (a - de) * (i + 1) / dias.length;
      this.caso.lecturas.push({ libroId: l.id, dia: texto(d), dispositivoId: "tablet", desdeFraccion: f1, hastaFraccion: f2, minutos: 30, actualizadoEn: d.toISOString() });
      const cuantas = Math.floor(notas * 2 * azar() + azar());
      for (let k = 0; k < cuantas; k++) this.nota(l, new Date(d.getTime() + (19 + azar() * 3.5) * 3_600_000), f1 + (f2 - f1) * azar());
    });
    this.caso.avance.set(l.id, a);
    return this;
  }

  nota(l: LibroLeido, cuando: Date, fraccion: number, fijo: Partial<Nota> & { mano?: boolean } = {}) {
    if (cuando > HOY) cuando = new Date(HOY.getTime() - azar() * 3_600_000);
    const id = "nota" + this.n++, r = azar(), { mano, ...resto } = fijo;
    const tipo = r < 0.8 ? "subrayado" : r < 0.88 ? "nota_margen" : r < 0.94 ? "marcador" : "nota_libro";
    const aMano = mano ?? (azar() < (tipo === "subrayado" ? 0.16 : tipo === "marcador" ? 0 : 0.5));
    const conTexto = tipo === "marcador" ? azar() < 0.2 : tipo !== "subrayado" ? !aMano : !aMano && azar() < 0.28;
    this.caso.notas.push({
      id, libroId: l.id, autor: "yo", dispositivoId: "tablet", tipo, etiquetas: [], enlaces: [], contenido: conTexto ? uno(TEXTOS) : "",
      color: uno(COLORES), estilo: r < 0.62 ? "fondo" : r < 0.72 ? "linea" : "ondulado",
      ...(tipo !== "nota_libro" && { ancla: { cfi: "x", fraccion, fraccionFin: Math.min(1, fraccion + 0.003), cita: tipo === "subrayado" ? uno(CITAS) : "", prefijo: "", sufijo: "" } }),
      creadoEn: cuando.toISOString(), actualizadoEn: cuando.toISOString(), version: 1, borrado: false, schemaVersion: 1, ...resto,
    } as Nota);
    if (aMano) this.caso.tinta.add(id);
    return this;
  }

  /** Una noche de mucho subrayar. */
  gran(l: LibroLeido, d: string, cuantas: number, f: number) {
    for (let k = 0; k < cuantas; k++) this.nota(l, new Date(dia(d).getTime() + (18.5 + k * 3.6 / cuantas) * 3_600_000), f + k * 0.002);
    return this;
  }
}

/** Lo que Juan podría tener hoy: dos semanas y tres libros. */
function pocos() {
  const c = new Cuaderno();
  const faro = libro("El faro de Punta Larga"), oficio = libro("El oficio de esperar"), sal = libro("La casa de sal", { sinPortada: true });
  c.leer(faro, "2026-12-11", "2026-12-20", { notas: 1.1 });
  faro.terminadoEn = "2026-12-20";
  c.leer(oficio, "2026-12-14", "2026-12-24", { cada: 0.55, notas: 0.9, a: 0.45 });
  c.leer(sal, "2026-12-22", "2026-12-24", { cada: 1, notas: 0, a: 0.12 });
  c.gran(oficio, "2026-12-19", 24, 0.2);
  return c.caso;
}

function cincoAnos() {
  const c = new Cuaderno();
  const inviernos = libro("Los inviernos de Aurelia"), cartas = libro("Cartas a un relojero"), rio = libro("El río sin nombre");
  const mapa = libro("Un mapa de la niebla", { quitado: true }), horas = libro("Las horas del norte", { sinPortada: true });
  const orilla = libro("La otra orilla"), faro = libro("El faro de Punta Larga"), jardin = libro("El jardín cerrado");
  // Leído dos veces: terminado en 2022 y releído en 2025.
  c.leer(inviernos, "2022-01-08", "2022-02-20", { notas: 0.7 });
  inviernos.terminadoEn = "2022-02-20";
  c.leer(inviernos, "2025-06-02", "2025-07-06", { notas: 0.9 });
  // Dejado y retomado, dos veces.
  c.leer(cartas, "2022-03-05", "2022-04-10", { a: 0.3 }).leer(cartas, "2022-11-12", "2022-12-08", { de: 0.3, a: 0.55 }).leer(cartas, "2024-02-03", "2024-03-15", { de: 0.55 });
  cartas.terminadoEn = "2024-03-15";
  c.leer(rio, "2022-03-20", "2022-07-30", { cada: 0.35, notas: 0.5 });
  c.leer(mapa, "2022-06-04", "2022-07-02", { notas: 0.8 });
  c.leer(horas, "2022-08-10", "2022-09-22", { notas: 0 }); // sin una sola nota
  horas.terminadoEn = "2022-09-22";
  c.leer(orilla, "2023-01-15", "2023-02-26", { notas: 0.9 });
  // De marzo a agosto de 2023 no hay nada.
  // Una noche de cuarenta notas, con tres libros a la vez.
  c.leer(faro, "2025-10-04", "2025-12-14", { cada: 0.45, notas: 0.6 }).gran(faro, "2025-11-15", 42, 0.5);
  c.leer(jardin, "2025-10-18", "2025-11-30", { cada: 0.5, notas: 0.7 });
  jardin.terminadoEn = "2025-11-30";
  // El resto, para llenar los años: uno detrás de otro, a veces de a dos.
  const titulos = PRINCIPIO.flatMap((p, i) => FINAL.map((f, k) => [`${p} ${f}`, (i * 7 + k * 11) % 72] as const)).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  let t = 0;
  for (const [desde, hasta] of [["2023-08-26", "2024-12-28"], ["2025-01-11", "2026-12-24"]] as const) {
    for (let d = dia(desde); d < dia(hasta); d = new Date(d.getTime() + (9 + azar() * 24) * 86_400_000)) {
      const l = libro(titulos[t++], { sinPortada: azar() < 0.1, quitado: azar() < 0.05 });
      const dura = 6 + Math.floor(azar() ** 2 * 50), fin = new Date(Math.min(dia(texto(d), dura).getTime(), dia("2026-12-24").getTime()));
      const llega = azar() < 0.75 && fin < dia("2026-12-20");
      c.leer(l, texto(d), texto(fin), { cada: 0.4 + azar() * 0.5, notas: azar() < 0.12 ? 0 : 0.3 + azar() * 0.8, a: llega ? 1 : 0.4 });
      if (llega) l.terminadoEn = texto(fin);
    }
  }
  return c.caso;
}

/** Las dos semanas de hoy, y lo leído antes: con fecha, con fecha aproximada y sin fecha. */
function conAntes() {
  const caso = pocos();
  caso.anteriores = [
    { libro: libro("La sombra del norte"), cuando: { desde: "2019-03-02", hasta: "2019-05-18" } },
    { libro: libro("Los nombres de Aurelia"), cuando: { desde: "2021-01-01", hasta: "2021-12-31", aproximada: true }, recuerdo: "En la casa de mis papás." },
    { libro: libro("El río que no vuelve", { sinPortada: true }), cuando: { desde: "2015-01-01", hasta: "2016-12-31", aproximada: true } },
    { libro: libro("Un mapa sin dueño"), cuando: { desde: "2024-08-01", hasta: "2024-08-31", aproximada: true } },
    { libro: libro("El jardín de sal"), recuerdo: "Me lo prestó Camila en el colegio." },
    { libro: libro("Las horas en la niebla") },
    { libro: libro("Cartas de Aurelia", { sinPortada: true }), recuerdo: "Lo perdí en un bus antes de terminarlo." },
  ];
  return caso;
}

export const CASOS: Record<string, { nombre: string; crear(): Caso }> = {
  pocos: { nombre: "Dos semanas", crear: pocos },
  anos: { nombre: "Cinco años", crear: cincoAnos },
  antes: { nombre: "Dos semanas y lo de antes", crear: conAntes },
  nada: { nombre: "Recién instalada", crear: () => new Cuaderno().caso },
};
export function crearCaso(nombre: string) { semilla = 77; cuantos = 0; return CASOS[nombre].crear(); }

/** Las portadas de la app son miniaturas ya dibujadas, no SVG. Aquí se convierten para que pesen lo mismo. */
export async function comoMiniaturas(libros: readonly LibroLeido[]) {
  await Promise.all(libros.map(async l => {
    if (!l.portada?.startsWith("data:")) return;
    const img = new Image();
    img.src = l.portada;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 320; c.height = 480;
    c.getContext("2d")!.drawImage(img, 0, 0, 320, 480);
    l.portada = URL.createObjectURL(await new Promise<Blob>(r => c.toBlob(b => r(b!), "image/jpeg", 0.85)));
  }));
}

/** Una hoja con letra ligada inventada: trazos que suben y bajan como palabras, no palabras de verdad. */
export function hojaInventada(id: string): Promise<Blob> {
  let s = [...id].reduce((n, x) => (n * 31 + x.charCodeAt(0)) % 2147483647, 7);
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const c = document.createElement("canvas");
  c.width = 720; c.height = 960;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, 720, 960);
  g.strokeStyle = "#1d2b4f"; g.lineWidth = 3.4; g.lineCap = g.lineJoin = "round";
  const renglones = 2 + Math.floor(r() * 3);
  for (let l = 0; l < renglones; l++) {
    const base = 120 + l * 62;
    for (let x = 60, fin = l === renglones - 1 ? 260 + r() * 250 : 620; x < fin; x += 24) {
      g.beginPath(); g.moveTo(x, base);
      for (let k = 0, letras = 2 + Math.floor(r() * 6); k < letras && x < fin + 30; k++) {
        const q = r(), w = 13 + r() * 8, alto = q < 0.2 ? 44 : q > 0.88 ? -26 : 19;
        g.bezierCurveTo(x + w * 0.9, base - 4, x + w * 0.9, base - alto, x + w * 0.45, base - alto);
        g.bezierCurveTo(x + w * 0.05, base - alto, x + w * 0.2, base + 3, x + w, base - (r() < 0.3 ? 6 : 0));
        x += w;
      }
      g.stroke();
    }
  }
  return new Promise(ok => c.toBlob(b => ok(b!)));
}

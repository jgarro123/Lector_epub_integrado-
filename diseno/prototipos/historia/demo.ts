// El recorrido del prototipo: una biblioteca de mentira, la historia y la espina de verdad de cada libro.
import { construirMapa } from "../../../app/src/core/mapa";
import type { Nota } from "../../../app/src/core/notas";
import { Espina } from "../../../app/src/espina";
import { ponerTema } from "../../../app/src/tema";
import { miniaturaHistoria } from "./dibujo";
import { HistoriaLectora, imagenDe } from "./historia";
import { CASOS, comoMiniaturas, crearCaso, hojaInventada, HOY, type Caso } from "./inventados";
import { construirHistoria, type Historia, type LibroLeido } from "./tiempo";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const q = new URLSearchParams(location.search);
let caso: Caso, historia: Historia;

const escritas = {
  conTinta: (n: Nota) => caso.tinta.has(n.id),
  tramos: (n: Nota) => caso.tinta.has(n.id) ? [{ paginaId: n.id, marca: "1", desde: 0, hasta: 1, parcial: false }] : [],
  imagen: hojaInventada,
};

function avisar(texto: string) {
  const a = $("#aviso-demo");
  a.textContent = texto;
  // Dentro del diálogo abierto, que está por encima de todo.
  (document.querySelector("dialog[open]:last-of-type") ?? document.body).append(a);
  a.hidden = false;
  clearTimeout(Number(a.dataset.t));
  a.dataset.t = String(setTimeout(() => { a.hidden = true; }, 2600));
}

// ——— De una pantalla a otra. «Atrás» deshace el camino. ———
type Parada = { que: "libro"; id: string; sitio?: unknown } | { que: "historia" };
const camino: Parada[] = [];
const dialogoEspina = $<HTMLDialogElement>("#espina");

const lector = { fraccionActual: 0.5, caracteresDelLibro: async () => 6e5, paginasDeCapitulo: async () => ({ total: 14, paginas: new Map() }) };
const aLaPagina = () => avisar("Aquí se abriría el libro en ese lugar.");
const espina = new Espina(lector as never, aLaPagina, aLaPagina, aLaPagina, escritas as never);
const interna = espina as unknown as { sitioLibro: unknown; vista?: { recordar(): void }; alSalir(): void; aHistoria(): void; miniHistoria(): string };

const vista = new HistoriaLectora({
  abrirLibro: (id, notaId) => {
    vista.cerrar();
    camino.push({ que: "libro", id });
    abrirEspina(id);
    if (notaId) avisar("En la app, la espina se abriría en esa nota.");
  },
  salir: () => { vista.cerrar(); camino.pop(); volver(); },
}, escritas as never);

function abrirEspina(id: string, sitio?: unknown) {
  const l = caso.libros.find(x => x.id === id)!;
  const notas = caso.notas.filter(n => n.libroId === id);
  // Sin el EPUB no hay capítulos: la espina de un libro quitado sale de una sola pieza.
  const capitulos = l.quitado ? [] : Array.from({ length: 12 }, (_, i) => ({ etiqueta: `Capítulo ${i + 1}`, fraccion: (i + 0.25 * Math.sin(i * 7 + id.length)) / 12, href: "" })).map((c, i) => i ? c : { ...c, fraccion: 0 });
  lector.fraccionActual = l.terminadoEn ? 1 : caso.avance.get(id) ?? 1;
  if (sitio) interna.sitioLibro = sitio;
  const antes = camino.at(-2);
  // Al quitar un libro se borra por dónde se iba: su espina no puede decir «Estás aquí».
  dialogoEspina.classList.toggle("sin-lugar", !!l.quitado);
  interna.miniHistoria = () => miniaturaHistoria(historia, innerWidth < 900 && innerHeight < 900 ? 110 : 160, undefined, id);
  espina.abrir(l.titulo + (l.quitado ? " · ya no está en tu biblioteca" : ""), construirMapa(notas, capitulos, id, escritas.conTinta), new Map(notas.map(n => [n.id, n])));
  $("#espina .volver-cajon").textContent = antes?.que === "historia" ? "Historia" : "Libros";
}
interna.alSalir = () => { camino.pop(); volver(); };
// Se entra a la historia por el mismo sitio por el que un capítulo vuelve a «Todo el libro».
interna.aHistoria = () => {
  const aqui = camino.at(-1);
  if (aqui?.que !== "libro") return;
  interna.vista?.recordar();
  aqui.sitio = interna.sitioLibro;
  // Si se vino de la historia, subir es volver a ella. Si no, se abre centrada en este libro.
  if (camino.at(-2)?.que === "historia") return espina.cerrar();
  callar(() => espina.cerrar());
  camino.push({ que: "historia" });
  vista.abrir(historia, { nombre: caso.libros.find(l => l.id === aqui.id)?.titulo ?? "Libro", libroId: aqui.id });
};
let callado = false;
const callar = (f: () => void) => { callado = true; f(); callado = false; };
const alSalir = interna.alSalir;
interna.alSalir = () => { if (!callado) alSalir(); };

let ultimoLibro: string | undefined;
function volver() {
  const p = camino.at(-1);
  if (p?.que === "historia") vista.reabrir(ultimoLibro);
  else if (p?.que === "libro") abrirEspina(p.id, p.sitio);
  else $("#pestana-historia").focus();
}
new MutationObserver(() => { const p = camino.at(-1); if (p?.que === "libro") ultimoLibro = p.id; }).observe(dialogoEspina, { attributes: true, attributeFilter: ["open"] });

function abrirHistoria() { camino.length = 0; camino.push({ que: "historia" }); vista.abrir(historia, { nombre: "Libros" }); }

// ——— La biblioteca de mentira ———
async function poner(nombre: string) {
  caso = crearCaso(nombre);
  await comoMiniaturas(caso.libros);
  historia = construirHistoria({ ...caso, ahora: HOY, conTinta: escritas.conTinta });
  document.querySelectorAll<HTMLElement>("[data-caso]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.caso === nombre)));
  const ultimo = (l: LibroLeido) => Math.max(...historia.tramos.filter(t => t.libro === l).map(t => t.hasta));
  const estante = $("#estante-demo");
  estante.innerHTML = caso.libros.filter(l => !l.quitado).sort((a, b) => ultimo(b) - ultimo(a))
    .map(l => `<button data-abrir-libro="${l.id}" aria-label="Espina de ${l.titulo}">${imagenDe({ libro: l })}</button>`).join("") ||
    "<p>Aún no hay libros.</p>";
}

ponerTema({ tema: "manila", modo: q.get("modo") === "oscuro" ? "oscuro" : "claro" });
$("#casos").innerHTML = Object.entries(CASOS).map(([id, c]) => `<button data-caso="${id}">${c.nombre}</button>`).join("");
document.addEventListener("click", ev => {
  const el = ev.target as Element;
  const c = el.closest<HTMLElement>("[data-caso]")?.dataset.caso;
  if (c) void poner(c);
  const l = el.closest<HTMLElement>("[data-abrir-libro]")?.dataset.abrirLibro;
  if (l) { camino.length = 0; camino.push({ que: "libro", id: l }); abrirEspina(l); }
});
$("#pestana-historia").onclick = abrirHistoria;
$("#cambiar-modo").onclick = () => ponerTema({ tema: "manila", modo: document.documentElement.dataset.modo === "oscuro" ? "claro" : "oscuro" });
Object.assign(window, { vista, espina, prototipo: () => ({ caso, historia, camino }) });
void poner(q.get("caso") ?? "anos").then(() => {
  if (q.has("historia")) abrirHistoria();
});

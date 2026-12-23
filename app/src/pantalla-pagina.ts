// Panel «Aa»: la página a tu medida, mientras lees. Ver docs/diseno.md, «La página a tu medida».
//
// Reúne en un solo sitio todo lo que cambia cómo se ve la lectura: tema y modo (claro u oscuro)
// y la tipografía (letra, tamaño, interlineado, márgenes…). Lo elegido se guarda en este
// dispositivo y vale para todos los libros. Cada cambio se ve al instante en la página.
import { buscarFuente, CATALOGO, cssFuentes, pilaCss } from "./catalogo-fuentes";
import { elegirTema, escucharTema, iniciarTema, leerPreferencia, TEMAS, temaActual, type PreferenciaModo } from "./tema";
import { estilosLibro } from "./tema-libro";
import { abrirHoja, cerrarHoja } from "./hojas";
import type { PantallaEncendida } from "./pantalla-encendida";
import {
  ANCHOS,
  atributosPaginador,
  guardarPagina,
  INTERLINEADOS,
  leerPagina,
  normalizar,
  predeterminada,
  TAMANO,
  tipoDeDispositivo,
  type Pagina,
} from "./tipografia";

/** Lo que el panel necesita del lector: poder cambiar los estilos y la disposición del libro. */
export interface LectorPintable {
  ponerEstilos(css: string): void;
  ponerDisposicion(atributos: Record<string, string>): void;
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/**
 * Arranca el tema y la página, los aplica al libro y monta el panel «Aa».
 * Si el dispositivo pasa de claro a oscuro, el libro se vuelve a pintar solo.
 */
export function montarPagina(lector: LectorPintable, pantalla: PantallaEncendida, guardarYCerrar: () => Promise<void>): void {
  const tipo = tipoDeDispositivo(matchMedia("(pointer: coarse)").matches);
  let pagina = leerPagina(tipo);

  // Las muestras del panel necesitan todas las letras en la página principal.
  const estilo = document.createElement("style");
  estilo.id = "fuentes-lectura";
  estilo.textContent = cssFuentes(CATALOGO);
  document.head.append(estilo);

  const pintarLibro = () => {
    const tema = temaActual();
    if (!tema) return;
    // Al libro solo se le pasa la letra elegida: no hace falta que cargue las once.
    lector.ponerEstilos(estilosLibro(tema.tokens, tema.modo, cssFuentes([buscarFuente(pagina.fuente)]), pagina));
    lector.ponerDisposicion(atributosPaginador(pagina, compacta.matches));
  };
  // Pantalla baja (el celular en horizontal): menos margen arriba y abajo. Si se gira, se recalcula.
  const compacta = matchMedia("(max-height: 540px)");
  compacta.addEventListener("change", pintarLibro);

  const panel = $("panel-pagina");
  panel.innerHTML = marcado(tipo, pantalla.disponible);

  // Pone cada botón como elegido o no, y los valores visibles. No redibuja el panel,
  // para que la fila de letras no pierda su desplazamiento.
  const reflejar = () => {
    const pref = leerPreferencia();
    const marcar = (selector: string, activo: (b: HTMLElement) => boolean) =>
      panel.querySelectorAll<HTMLElement>(selector).forEach((b) => b.setAttribute("aria-pressed", String(activo(b))));
    marcar("[data-tema]", (b) => b.dataset.tema === pref.tema);
    marcar("[data-modo]", (b) => b.dataset.modo === pref.modo);
    marcar("[data-fuente]", (b) => b.dataset.fuente === pagina.fuente);
    marcar("[data-interlineado]", (b) => Number(b.dataset.interlineado) === pagina.interlineado);
    marcar("[data-margen]", (b) => b.dataset.margen === pagina.margen);
    marcar("[data-ancho]", (b) => Number(b.dataset.ancho) === pagina.ancho);
    marcar("[data-columnas]", (b) => Number(b.dataset.columnas) === pagina.columnas);
    marcar("[data-alineacion]", (b) => b.dataset.alineacion === pagina.alineacion);
    marcar("[data-guiones]", () => pagina.guiones);
    marcar("[data-grosor]", (b) => b.dataset.grosor === pagina.grosor);
    marcar("[data-parrafos]", (b) => b.dataset.parrafos === pagina.parrafos);
    marcar("[data-encendida]", (b) => (b.dataset.encendida === "si") === pantalla.activa);
    const fuente = buscarFuente(pagina.fuente);
    $("pagina-fuente").textContent = fuente.nombre;
    $("pagina-tam").textContent = `${pagina.tam} px`;
    $("pagina-regla").style.setProperty("--pos", String((pagina.tam - TAMANO.minimo) / (TAMANO.maximo - TAMANO.minimo)));
    $("pagina-regla").dataset.valor = String(pagina.tam);
    $("pagina-grosor-nota").textContent = fuente.variable ? "" : "esta letra solo trae normal y negrita";
  };

  const cambiar = (cambios: Partial<Pagina>) => {
    pagina = normalizar({ ...pagina, ...cambios }, predeterminada(tipo));
    guardarPagina(pagina);
    pintarLibro();
    reflejar();
  };

  panel.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button, .regla");
    if (!b) return;
    const d = b.dataset;
    if (b.id === "btn-cerrar-pagina") return cerrarHoja();
    if (b.id === "btn-restablecer-pagina") return cambiar(predeterminada(tipo));
    if (b.classList.contains("regla")) {
      const caja = b.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, ((e as MouseEvent).clientX - caja.left) / caja.width));
      return cambiar({ tam: Math.round(TAMANO.minimo + x * (TAMANO.maximo - TAMANO.minimo)) });
    }
    if (d.tema || d.modo) {
      const pref = leerPreferencia();
      elegirTema({ tema: d.tema ?? pref.tema, modo: (d.modo as PreferenciaModo) ?? pref.modo });
      return reflejar(); // elegirTema avisa a escucharTema, que vuelve a pintar el libro
    }
    if (d.encendida) {
      pantalla.elegir(d.encendida === "si");
      return reflejar();
    }
    if (d.fuente) cambiar({ fuente: d.fuente });
    if (d.paso) cambiar({ tam: pagina.tam + Number(d.paso) });
    if (d.interlineado) cambiar({ interlineado: Number(d.interlineado) });
    if (d.margen) cambiar({ margen: d.margen as Pagina["margen"] });
    if (d.ancho) cambiar({ ancho: Number(d.ancho) });
    if (d.columnas) cambiar({ columnas: Number(d.columnas) as 1 | 2 });
    if (d.alineacion) cambiar({ alineacion: d.alineacion as Pagina["alineacion"] });
    if (d.guiones) cambiar({ guiones: !pagina.guiones });
    if (d.grosor) cambiar({ grosor: d.grosor as Pagina["grosor"] });
    if (d.parrafos) cambiar({ parrafos: d.parrafos as Pagina["parrafos"] });
  });

  // El engranaje conserva el acceso directo a los ajustes de lectura.
  $("btn-aa").addEventListener("click", async () => {
    if (!panel.hidden) return cerrarHoja();
    await guardarYCerrar();
    abrirHoja(panel);
    reflejar();
  });

  escucharTema(pintarLibro);
  iniciarTema();
  pintarLibro();
  reflejar();
}

// ---------------------------------------------------------------------------------------------
// Marcado del panel. Los textos de la interfaz, en español; cada botón lleva en data-* lo que cambia.

function opciones(titulo: string, contenido: string, valor = "") {
  return `<div class="pagina-seccion"><h3>${titulo}<span>${valor}</span></h3><div class="pagina-opciones">${contenido}</div></div>`;
}

// Iconitos dibujados con líneas: el interlineado (tres renglones) y los márgenes (una columna).
const icoLineas = (sep: number) =>
  `<span class="ico" aria-hidden="true">${[0, 1, 2].map(() => `<i style="margin-bottom:${sep}px"></i>`).join("")}</span>`;
const icoMargen = (m: number) =>
  `<span class="ico ico-margen" aria-hidden="true" style="padding:0 ${m}px">${[0, 1, 2].map(() => "<i></i>").join("")}</span>`;

function marcado(tipo: string, conPantalla: boolean): string {
  const temas = TEMAS.map(
    (t) => `<button class="pagina-tema" data-tema="${t.id}">
      <span class="muestras" aria-hidden="true">${[t.claro.papel, t.claro.tinta, t.claro.acento, t.claro.apoyo]
        .map((c) => `<i style="background:${c}"></i>`)
        .join("")}</span>${t.nombre}</button>`,
  ).join("");
  const modos = [
    ["sistema", "Como el dispositivo"],
    ["claro", "Claro"],
    ["oscuro", "Oscuro"],
  ]
    .map(([m, n]) => `<button data-modo="${m}">${n}</button>`)
    .join("");
  const letras = CATALOGO.map(
    (f) => `<button class="pagina-letra" data-fuente="${f.id}" title="${f.nota}">
      <span class="muestra" style="font-family:${pilaCss(f).replace(/"/g, "'")}">Aa ñ</span>
      <span class="nombre">${f.nombre}</span><span class="nota">${f.nota}</span></button>`,
  ).join("");

  return `<header class="pagina-cabecera"><span class="aa">Aa</span> La página
      <span class="tenue">en este ${tipo === "tablet" ? "dispositivo táctil" : "PC"} · para todos los libros</span>
      <button id="btn-cerrar-pagina" aria-label="Cerrar el panel de la página">✕</button></header>
    <div class="pagina-seccion"><h3>Tamaño<span id="pagina-tam"></span></h3>
      <div class="pagina-tamano">
        <button data-paso="-1" class="menor" aria-label="Letra más pequeña">A</button>
        <div class="regla" id="pagina-regla" role="slider" aria-label="Tamaño de letra" aria-valuemin="${TAMANO.minimo}" aria-valuemax="${TAMANO.maximo}"><span class="marcas"></span><span class="cursor"></span></div>
        <button data-paso="1" class="mayor" aria-label="Letra más grande">A</button>
      </div></div>
    <div class="pagina-seccion"><h3>Letra<span id="pagina-fuente"></span></h3><div class="pagina-letras">${letras}</div></div>
      ${opciones("Márgenes", (["estrecho", "medio", "amplio"] as const).map((m, i) => `<button data-margen="${m}">${icoMargen(1 + i * 3)}${m}</button>`).join(""))}
    <div class="pagina-seccion"><h3>Tema</h3><div class="pagina-opciones">${temas}</div></div>
    <div class="pagina-seccion"><h3>Modo</h3><div class="pagina-opciones">${modos}</div></div>
    <details id="mas-ajustes"><summary>Más ajustes</summary>
    <div class="pagina-rejilla">
      ${opciones("Interlineado", INTERLINEADOS.map((v, i) => `<button data-interlineado="${v}">${icoLineas(1 + i * 1.3)}${String(v).replace(".", ",")}</button>`).join(""))}
      ${opciones("Letras por línea", ANCHOS.map((a) => `<button data-ancho="${a}">${a}</button>`).join(""))}
      ${opciones("Columnas", '<button data-columnas="1">Una</button><button data-columnas="2">Dos</button>', "dos, si caben")}
      ${opciones("Alineación", '<button data-alineacion="justificado">Justificada</button><button data-alineacion="bandera">En bandera</button><button data-guiones="1">Guiones</button>')}
      ${opciones("Párrafos", '<button data-parrafos="sangria">Sangría</button><button data-parrafos="espacio">Espacio</button>')}
      <div class="pagina-seccion"><h3>Grosor<span id="pagina-grosor-nota"></span></h3><div class="pagina-opciones">
        <button data-grosor="fino">Fino</button><button data-grosor="normal">Normal</button><button data-grosor="firme">Firme</button></div></div>
      ${conPantalla ? opciones("Pantalla al leer", '<button data-encendida="si">Siempre encendida</button><button data-encendida="no">Se apaga sola</button>') : ""}
    </div>
    </details>
    <div class="pagina-pie"><button id="btn-restablecer-pagina">Volver a lo de partida</button></div>`;
}

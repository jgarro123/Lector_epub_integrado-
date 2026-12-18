// Punto de entrada de la app: conecta la interfaz (index.html) con el lector, la biblioteca,
// las notas, el sistema de actualizaciones y el panel de Google Drive.
import { getVersion } from "@tauri-apps/api/app";
import { Lector, type Ubicacion } from "./lector";
import {
  cargarArchivo,
  cargarLibro,
  cargarLibroAbierto,
  cargarProgreso,
  guardarLibroAbierto,
  obtenerDispositivoId,
  olvidarLibroAbierto,
} from "./almacen";
import { anadirLibro, completarColores, migrarDesdeV01, quitarLibro, registrarLectura } from "./biblioteca";
import { colorDePortada, leerMetadatos } from "./metadatos";
import { PantallaBiblioteca } from "./pantalla-biblioteca";
import { PantallaBusqueda } from "./pantalla-busqueda";
import { PantallaNotas } from "./pantalla-notas";
import { abrirDescarga, buscarActualizacion } from "./actualizaciones";
import { montarPanelDrive } from "./panel-drive";
import { reenviarSiEsRetorno } from "./retorno-oauth";
import "./fuentes";
import { montarPagina } from "./pantalla-pagina";
import { montarBarras, montarPestanas } from "./navegacion";
import { hayHojaAbierta, montarHojas } from "./hojas";

// Atajo para buscar elementos de la página por su id.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

montarHojas();
montarPestanas();
const barras = montarBarras();
const zona = $("zona-lectura");
const selector = $<HTMLInputElement>("selector");
const titulo = $("titulo-libro");
const progreso = $("progreso");
const botonCapitulo = $<HTMLButtonElement>("btn-cajon-capitulo");

let libroActual: string | null = null; // libroId del libro abierto
let apertura: symbol | undefined;
let restaurando = false;
let posicionAlArrancar: string | undefined;
let lecturaEnCurso = Promise.resolve();
const dispositivo = obtenerDispositivoId(); // promesa: se resuelve una vez y se reutiliza

// Cambia entre la biblioteca y el lector (el CSS muestra u oculta según data-vista).
function verVista(vista: "biblioteca" | "lector") {
  barras.ocultar();
  document.body.dataset.vista = vista;
}

const lector = new Lector(zona, {
  async alMoverse(ubicacion: Ubicacion) {
    if (!libroActual) return;
    void notas.guardarPendiente();
    if (!botonCapitulo.disabled) notas.actualizarPagina(ubicacion.cfi);
    if (ubicacion.fraction !== undefined) {
      const capitulo = ubicacion.tocItem?.label ? ` · ${ubicacion.tocItem.label}` : "";
      progreso.textContent = `${Math.round(ubicacion.fraction * 100)} %${capitulo}`;
    }
    // Reabrir una posición guardada al arrancar no cuenta como una lectura
    // nueva que deba pisar lo último que se leyó en otro dispositivo.
    if (libroActual && ubicacion.cfi && !restaurando && !lector.lecturaSuspendida) {
      posicionAlArrancar = undefined;
      const id = libroActual;
      const { cfi } = ubicacion;
      // El cierre espera también el registro del día, que se guarda después de la posición.
      lecturaEnCurso = lecturaEnCurso.then(async () => registrarLectura(
        id, { cfi, fraccion: ubicacion.fraction, capitulo: ubicacion.tocItem?.label },
        await dispositivo,
      )).catch(error => console.error("No se pudo guardar el avance", error));
      await lecturaEnCurso;
    }
  },
  // Una selección abre la barra. El subrayado y el punto del margen abren el mismo globo.
  alSeleccionar: (seleccion) => void notas.alSeleccionar(seleccion),
  alTocarMarca: (cfi) => void notas.alTocarMarca(cfi),
  alTocarCentro() {
    if (busqueda.listaVisible) busqueda.cerrar();
    else if (notas.cajonVisible) void notas.cerrarHojas();
    else barras.alternar();
  },
  alPasarPagina: barras.alPasarPagina,
  alCambiarSalto(activo) {
    $("btn-volver-salto").hidden = !activo;
    if (!activo && busqueda.navegando) busqueda.cerrar();
  },
  alPedirBusqueda: () => void busqueda.abrir(),
  alPedirNotas: barras.notas,
  alPulsarEscape() {
    if (busqueda.listaVisible || (busqueda.navegando && !hayHojaAbierta())) {
      busqueda.cerrar();
      return true;
    }
    if (!hayHojaAbierta()) return false;
    void notas.cerrarHojas();
    return true;
  },
});
const notas = new PantallaNotas(lector, dispositivo);
const busqueda = new PantallaBusqueda(lector, () => notas.cerrarHojas(), barras);

// Ajustes de lectura: colores, letra, tamaño y márgenes de la página.
// Si el dispositivo cambia entre claro y oscuro, el libro abierto se vuelve a pintar al momento.
montarPagina(lector, () => notas.cerrarHojas());

const biblioteca = new PantallaBiblioteca($("lista-libros"), $("bienvenida"), {
  abrir: (libroId) => abrirLibro(libroId),
  estadoDescarga: (id) => panelDrive.estadoDescarga(id),
  quitar: async (libroId) => {
    await quitarLibro(libroId);
    panelDrive.quitarDescarga(libroId);
    await biblioteca.mostrar();
  },
});

async function mostrarBiblioteca() {
  // Volver cancela también una apertura que aún no terminó de paginar.
  apertura = undefined;
  restaurando = false;
  libroActual = null;
  posicionAlArrancar = undefined;
  busqueda.olvidarLibro();
  await notas.cerrar(); // guarda antes la nota que se estuviera escribiendo
  // Un lector oculto puede emitir ubicaciones al volver a mostrarse y atribuir
  // su avance al libro siguiente. Cerrarlo también libera el EPUB en memoria.
  lector.cerrar();
  titulo.textContent = "";
  titulo.removeAttribute("title");
  progreso.textContent = "";
  verVista("biblioteca");
  await biblioteca.mostrar();
}

async function abrirLibro(libroId: string, reabrir = false) {
  if (apertura) return;
  // Incluso al reabrir el mismo EPUB, cada apertura tiene su propio turno.
  const turno = apertura = Symbol();
  const estado = $("estado-libro");
  estado.hidden = true;
  try {
    await abrirEnLector(libroId, reabrir, turno);
  } catch (error) {
    if (apertura !== turno) return;
    await mostrarBiblioteca();
    estado.textContent = error instanceof Error && !(error instanceof TypeError) ? error.message :
      "No se pudo descargar el libro. Revisa la conexión y vuelve a tocar la portada.";
    estado.hidden = false;
  } finally {
    if (apertura === turno) {
      apertura = undefined;
      restaurando = false;
    }
  }
}

async function abrirEnLector(libroId: string, reabrir: boolean, turno: symbol) {
  const [libro, archivo, avance] = await Promise.all([
    cargarLibro(libroId),
    cargarArchivo(libroId),
    cargarProgreso(libroId),
  ]);
  if (!libro) return mostrarBiblioteca();
  if (!archivo) {
    $("estado-libro").textContent = "Descargando «" + libro.titulo + "»…";
    $("estado-libro").hidden = false;
  }
  const epub = archivo ?? await panelDrive.descargar(libro);
  if (apertura !== turno) return;
  $("estado-libro").hidden = true;
  restaurando = reabrir && !!avance;
  posicionAlArrancar = reabrir ? avance?.cfi : undefined;

  libroActual = libroId;
  titulo.textContent = libro.titulo;
  titulo.title = libro.titulo;
  // Foliate anuncia el primer porcentaje antes de terminar de inicializar la vista.
  // Hasta entonces el lector todavía no puede identificar el capítulo de la nota.
  busqueda.olvidarLibro();
  botonCapitulo.disabled = true;
  notas.actualizarPagina();
  verVista("lector");
  await guardarLibroAbierto(libroId);
  if (apertura !== turno) return;
  try {
    const marcas = await notas.cargarLibro(libroId); // una marca por pasaje, aunque haya varias notas
    if (apertura !== turno) return;
    await lector.abrir(epub, avance?.cfi, marcas);
    if (apertura !== turno) return;
    notas.prepararCajon(libro.titulo);
    botonCapitulo.disabled = false;
    busqueda.habilitar();
    notas.actualizarPagina(lector.ubicacionActual());
  } catch (error) {
    if (apertura !== turno) return;
    console.error(error);
    // Sin un documento que reciba el toque central tampoco habría cómo volver.
    // El mismo aviso de la biblioteca sirve para un EPUB que no se puede abrir.
    await olvidarLibroAbierto();
    throw new Error("No se pudo abrir el libro.");
  }
}

// "Añadir libro": abre el selector de archivos del sistema (se pueden elegir varios).
$("btn-abrir").addEventListener("click", () => selector.click());
selector.addEventListener("change", async () => {
  const archivos = Array.from(selector.files ?? []);
  selector.value = "";
  if (archivos.length === 0) return;
  const anadidos: string[] = [];
  for (const archivo of archivos) {
    try {
      anadidos.push((await anadirLibro(archivo, leerMetadatos)).libro.libroId);
    } catch (error) {
      console.error(`No se pudo añadir ${archivo.name}`, error);
    }
  }
  // Con un solo libro, se abre directamente; con varios, se muestra la biblioteca.
  if (anadidos.length === 1) await abrirLibro(anadidos[0]);
  else await mostrarBiblioteca();
});

// Volver a la biblioteca: la próxima vez que abras la app empezará ahí.
$("btn-biblioteca").addEventListener("click", async () => {
  await olvidarLibroAbierto();
  await mostrarBiblioteca();
  void panelDrive.alSalir();
});

// Pasar página: botones, teclado y (dentro del libro) deslizar el dedo.
$("btn-anterior").addEventListener("click", () => lector.anterior());
$("btn-siguiente").addEventListener("click", () => lector.siguiente());
document.addEventListener("keydown", (ev) => {
  if (libroActual) lector.teclado(ev);
});

// Pregunta a GitHub si hay una versión nueva. Va por su cuenta: no espera a que cargue ningún libro.
async function comprobarActualizaciones(version: string) {
  try {
    const nueva = await buscarActualizacion(version);
    if (nueva) {
      $("aviso-texto").textContent = `Hay una versión nueva: v${nueva.version}`;
      $("btn-descargar").addEventListener("click", () => abrirDescarga(nueva.url));
      $("btn-cerrar-aviso").addEventListener("click", () => ($("aviso-version").hidden = true));
      $("aviso-version").hidden = false;
    }
  } catch (error) {
    console.warn("No se pudo comprobar si hay actualizaciones", error);
  }
}

// Al arrancar: versión, actualizaciones (en paralelo), migración desde la v0.1 y
// reabrir el libro que estaba abierto, o mostrar la biblioteca.
async function arrancar() {
  // Fuera de Tauri (por ejemplo, probando en un navegador normal) no hay versión de app.
  const version = await getVersion().catch(() => "0.0.0");
  $("version").textContent = `v${version}`;
  void comprobarActualizaciones(version);

  try {
    await migrarDesdeV01(leerMetadatos, await dispositivo);
  } catch (error) {
    console.error("No se pudo migrar el libro de la v0.1", error);
  }
  // Los libros añadidos con la v0.2.0 aún no tienen color: se calcula una sola vez.
  await completarColores(colorDePortada).catch((error) => console.error("No se pudo dar color a los libros", error));

  const abierto = await cargarLibroAbierto();
  if (abierto) await abrirLibro(abierto, true);
  else await mostrarBiblioteca();
}

// Si esta página es la ventana emergente que vuelve de Google (solo en navegador), no arranca la app.
let panelDrive: ReturnType<typeof montarPanelDrive>;
if (!reenviarSiEsRetorno()) {
  panelDrive = montarPanelDrive(async () => {
    if (!libroActual) return biblioteca.mostrar();
    const id = libroActual;
    await notas.recibirCambios();
    // Si la lectura ya avanzó aquí, no desplazar la página bajo el dedo.
    const avance = posicionAlArrancar && await cargarProgreso(id);
    if (avance && posicionAlArrancar && id === libroActual && avance.cfi !== posicionAlArrancar && !notas.hayEditor && !lector.lecturaSuspendida) {
      restaurando = true;
      try {
        await lector.irAMarcador(avance.cfi);
      } finally {
        restaurando = false;
        posicionAlArrancar = undefined;
      }
    }
  }, () => notas.hayEditor || !!apertura, async () => {
    if (notas.hayEditor) await notas.guardarPendiente();
    await lecturaEnCurso;
  }, (id, estado) => biblioteca.actualizarDescarga(id, estado));
  void arrancar().then(() => panelDrive.iniciar());
}

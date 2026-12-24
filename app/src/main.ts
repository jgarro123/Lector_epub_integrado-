// Punto de entrada de la app: conecta la interfaz (index.html) con el lector, la biblioteca,
// las notas, el sistema de actualizaciones y el panel de Google Drive.
import { getVersion } from "@tauri-apps/api/app";
import { Lector, type Ubicacion } from "./lector";
import {
  cargarArchivo,
  cargarLibro,
  cargarLibroAbierto,
  cargarNota,
  cargarProgreso,
  guardarLibroAbierto,
  obtenerDispositivoId,
  olvidarLibroAbierto,
} from "./almacen";
import { anadirLibro, completarColores, completarFichas, guardarPosicion, migrarDesdeV01, quitarLibro, registrarLectura } from "./biblioteca";
import { colorDePortada, leerDatos, leerMetadatos, leerMetadatosYDatos } from "./metadatos";
import { PantallaBiblioteca } from "./pantalla-biblioteca";
import { Aguila } from "./aguila";
import { montarEntrada } from "./entrada";
import { PantallaFichaLibro } from "./pantalla-ficha-libro";
import { PantallaBusqueda } from "./pantalla-busqueda";
import { camaraDelDispositivo } from "./camara";
import { libroDeLaFoto, PantallaFoto } from "./pantalla-foto";
import { PantallaNotas } from "./pantalla-notas";
import { PantallaIndice } from "./pantalla-indice";
import { PantallaSorpresa } from "./pantalla-sorpresa";
import { PantallaFichero } from "./pantalla-fichero";
import { PantallaHistoria } from "./pantalla-historia";
import { Escritas } from "./escritas";
import { avisarEscritas } from "./hoja-escrita";
import { puenteConLasNotas, type Vuelta } from "./las-notas";
import { acomodarPagina } from "./acomodar-pagina";
import { avanceDeOtro } from "./avance-de-otro";
import { estadoSync, completarRecuerdos } from "./almacen-sync";
import { escucharAtras } from "./atras";
import type { Nota } from "./core/notas";
import { abrirDescarga, buscarActualizacion } from "./actualizaciones";
import { montarPanelDrive } from "./panel-drive";
import { reenviarSiEsRetorno } from "./retorno-oauth";
import "./fuentes";
import { montarPagina } from "./pantalla-pagina";
import { pantallaDelDispositivo } from "./pantalla-encendida";
import { montarBarras, montarPestanas } from "./navegacion";
import { abrirHoja, cerrarHoja, hayHojaAbierta, montarHojas } from "./hojas";

// Atajo para buscar elementos de la página por su id.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const elegirPestana = montarPestanas(id => {
  if (id === "pestana-historia") {
    const actual = document.querySelector("#pestanas [aria-selected='true']");
    return void historia.entrar(actual?.textContent ?? "Libros");
  }
  if (id !== "pestana-notas") return;
  void sorpresa.entrar();
  void fichero.entrar();
});
const barras = montarBarras();
const pantalla = pantallaDelDispositivo();
const zona = $("zona-lectura");
const selector = $<HTMLInputElement>("selector");
const titulo = $("titulo-libro");
const progreso = $("progreso");
const botonCapitulo = $<HTMLButtonElement>("btn-cajon-capitulo");

let libroActual: string | null = null; // libroId del libro abierto
let apertura: symbol | undefined;
let restaurando = false;
// Se abrió el libro solo para ver una nota. Hasta pasar una página, no cuenta como lectura:
// ni cambia el avance, ni sube el libro a «Leyendo ahora», ni se reabre la próxima vez.
let consultando = false;
// De la espina de un libro, abierta desde la historia, se pasó a su página. Sin haber leído nada allí,
// «atrás» devuelve a la historia.
let deLaHistoria = false;
const CLAVE_AVANCE = "mi-lector.avance-descartado";
const entrada = montarEntrada(); // lo primero: tapa la app mientras se prepara
const CLAVE_VERSION = "mi-lector.version-descartada";
let posicionAlArrancar: string | undefined;
let lecturaEnCurso = Promise.resolve();
const dispositivo = obtenerDispositivoId(); // promesa: se resuelve una vez y se reutiliza

// Cambia entre la biblioteca y el lector (el CSS muestra u oculta según data-vista).
function verVista(vista: "biblioteca" | "lector") {
  barras.ocultar();
  document.body.dataset.vista = vista;
  pantalla.alLeer(vista === "lector");
  if (vista === "lector") aguila.quitar();
}

const lector = new Lector(zona, {
  async alMoverse(ubicacion: Ubicacion) {
    if (!libroActual) return;
    void notas.guardarPendiente();
    if (!botonCapitulo.disabled) notas.actualizarPagina(ubicacion.cfi);
    acomodar();
    if (ubicacion.fraction !== undefined) {
      const capitulo = ubicacion.tocItem?.label ? ` · ${ubicacion.tocItem.label}` : "";
      progreso.textContent = `${Math.round(ubicacion.fraction * 100)} %${capitulo}`;
    }
    // Reabrir una posición guardada al arrancar no cuenta como una lectura
    // nueva que deba pisar lo último que se leyó en otro dispositivo.
    if (libroActual && ubicacion.cfi && !restaurando && !consultando && !lector.lecturaSuspendida) {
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
  // Con algo abierto, tocar la página siempre lo cierra. Sin nada, el centro alterna las barras.
  alTocarCentro() {
    if (!cerrarAlTocar()) barras.alternar();
  },
  alTocarLado: () => void cerrarAlTocar(),
  // Las barras se van al pedir la página y no cuando termina de deslizarse: si se fueran
  // después, un toque en «Aa» podría caer en la esquina que tapaban y marcar la página.
  alEmpezarPagina: () => barras.alPasarPagina(),
  alPasarPagina(manual, avisada) {
    if (manual) empezarALeer();
    $("aviso-avance").hidden = true;
    // La nota habla de la página que se deja: se cierra (ya se guarda sola).
    if (manual && !$("globo-nota").hidden) void notas.cerrarHojas().then(barras.ocultar);
    else {
      if (manual && !$("hoja-nota-pie").hidden) cerrarHoja();
      if (!avisada) barras.alPasarPagina();
    }
  },
  alCambiarSalto(estado) {
    $("volver-salto").hidden = !estado;
    $("volver-salto").dataset.estado = estado ?? "";
    if (estado !== "flotante" && busqueda.navegando) busqueda.cerrar();
    // Se volvió, se decidió quedarse o se pasó de página: la foto ya no hace falta.
    if (estado !== "flotante") foto.terminar();
  },
  alRecuperarLectura(partida) {
    const id = libroActual;
    if (!id) return;
    lecturaEnCurso = lecturaEnCurso.then(async () => guardarPosicion(id, partida, await dispositivo))
      .catch(error => console.error("No se pudo recuperar el avance", error));
  },
  async alAbrirNotaAlPie(nota, irAlli) {
    await notas.cerrarHojas();
    $("texto-nota-pie").replaceChildren(nota);
    $("btn-ir-nota-pie").onclick = () => {
      cerrarHoja();
      void irAlli().catch(error => console.error("No se pudo abrir la nota en su página", error));
    };
    abrirHoja($("hoja-nota-pie"));
  },
  alPedirBusqueda: () => void busqueda.abrir(),
  alPedirNotas: barras.notas,
  alPulsarEscape: () => cerrarLoUltimo(),
  hayPanel: hayHojaAbierta,
});
function empezarALeer() {
  if (!consultando || !libroActual) return;
  consultando = deLaHistoria = false;
  void guardarLibroAbierto(libroActual);
}
// «Me quedo aquí» también es empezar a leer. Se escucha antes que el propio botón.
$("btn-quedarse").addEventListener("click", empezarALeer, true);

const escritas = new Escritas(dispositivo, puenteConLasNotas(), () => {
  void fichero.actualizar();
  void notas.actualizarEscritas();
  void panelDrive.alCambiarEscritas();
});
const notas = new PantallaNotas(lector, dispositivo, escritas);
const leerAhi = (nota: Nota) => void abrirLibro(nota.libroId, false, () => notas.encontrar(nota.id));
const sorpresa = new PantallaSorpresa(dispositivo, leerAhi, () => {
  elegirPestana("pestana-notas");
  void fichero.entrar();
});
const fichero = new PantallaFichero(escritas, leerAhi);
const busqueda = new PantallaBusqueda(lector, () => notas.cerrarHojas(), barras);
const foto = new PantallaFoto(lector, camaraDelDispositivo(), () => libroActual, () => notas.cerrarHojas());
new PantallaIndice(lector, () => notas.cerrarHojas());
$("btn-cerrar-nota-pie").onclick = () => cerrarHoja();
const acomodar = () => acomodarPagina(zona, lector, notas.pasajeAbierto);
montarHojas(acomodar);

function cerrarAlTocar() {
  if (busqueda.listaVisible) busqueda.cerrar();
  else if (hayHojaAbierta()) void notas.cerrarHojas();
  else return false;
  return true;
}

// Una sola regla para Esc y para el botón Atrás de Android: cerrar lo último que se abrió.
// «Volver a donde ibas» no entra aquí: mover el libro no es cerrar algo.
function cerrarLoUltimo() {
  if (foto.cerrar()) return true;
  if (notas.retrocederEspina() || historia.retroceder()) return true;
  if (panelDrive.cerrar() || fichaLibro.cerrar()) return true;
  if (busqueda.listaVisible) busqueda.cerrar();
  // Una segunda pulsación mientras se guarda la nota cierra después el cajón al que se vuelve.
  else if (hayHojaAbierta() || notas.cerrando) void notas.cerrarUna();
  else if (lector.haySeleccion) lector.limpiarSeleccion();
  else if (busqueda.navegando) busqueda.cerrar();
  else return fichero.cerrar();
  return true;
}

// Ajustes de lectura: colores, letra, tamaño y márgenes de la página.
// Si el dispositivo cambia entre claro y oscuro, el libro abierto se vuelve a pintar al momento.
montarPagina(lector, pantalla, () => notas.cerrarHojas());

const biblioteca = new PantallaBiblioteca($("lista-libros"), $("bienvenida"), {
  abrir: (libroId) => abrirLibro(libroId),
  estadoDescarga: (id) => panelDrive.estadoDescarga(id),
  verFicha: (libroId) => void fichaLibro.abrir(libroId),
});
const aguila = new Aguila($("biblioteca"), $("lista-libros"));

const fichaLibro = new PantallaFichaLibro(dispositivo, {
  abrir: (libroId) => void abrirLibro(libroId),
  // Ver las notas no es leer: el libro se abre de consulta y no mueve el avance.
  verNotas: (libroId) => void abrirLibro(libroId, false, async () => barras.notas()),
  verAutor: (nombre) => biblioteca.buscador.verAutor(nombre),
  quitar: async (libroId) => {
    await quitarLibro(libroId);
    panelDrive.quitarDescarga(libroId);
    await mostrarFichero();
  },
  alCambiar: () => biblioteca.mostrar(),
  leerDatos,
  conTinta: (nota) => escritas.conTinta(nota),
});

// ——— La historia lectora ———
// Al volver de una espina la biblioteca se prepara debajo, tapada. El águila espera a que se vea.
let aguilaPendiente = false;
const historia = new PantallaHistoria({
  abrirEspina: libroId => void verEspina(libroId),
  cancelar: () => void mostrarBiblioteca(),
  alSalir() {
    if (aguilaPendiente) aguila.volar();
    aguilaPendiente = false;
  },
  conTinta: nota => escritas.conTinta(nota),
});

/**
 * La espina de un libro, encima de la historia. El libro se abre debajo de consulta: no suma un día de
 * lectura, no mueve la posición, no cambia el libro que se reabre y no manda nada a Drive.
 */
async function verEspina(libroId: string) {
  if (apertura) return;
  const turno = apertura = Symbol();
  try {
    await escritas.preparadas();
    await abrirEnLector(libroId, false, turno, async () => {
      historia.espinaLista();
      notas.abrirEspina({
        nombre: "Historia",
        alCerrar(saliendo) {
          if (saliendo) return void mostrarBiblioteca().then(() => historia.volverDe(libroId));
          // Se eligió un pasaje o un capítulo: se ve en su página.
          deLaHistoria = true;
          historia.esconder();
        },
      });
    });
    // Si el libro se quitó desde otro dispositivo entretanto, no hay espina: que no siga diciendo que abre.
    if (!apertura || apertura === turno) historia.espinaLista();
  } catch (error) {
    if (apertura !== turno) return;
    console.error("No se pudo abrir la espina", error);
    await mostrarBiblioteca();
    historia.noSePudo(error instanceof Error && !(error instanceof TypeError) ? error.message :
      "No se pudo descargar el libro. Revisa la conexión y vuelve a tocar su portada.");
  } finally {
    if (apertura === turno) apertura = undefined;
  }
}

async function volverALaHistoria(libroId: string) {
  await mostrarBiblioteca();
  await historia.reabrir(libroId);
}

// Las dos pestañas: los libros y la nota que te encuentra. Y la historia, si está abierta encima.
async function mostrarFichero() {
  await biblioteca.mostrar();
  await fichaLibro.actualizar();
  await Promise.all([sorpresa.actualizar(), fichero.actualizar(), historia.actualizar()])
    .catch(error => console.error("No se pudieron mostrar las notas", error));
}

async function mostrarBiblioteca() {
  // Volver cancela también una apertura que aún no terminó de paginar.
  apertura = undefined;
  restaurando = false;
  libroActual = null;
  consultando = deLaHistoria = false;
  posicionAlArrancar = undefined;
  busqueda.olvidarLibro();
  foto.olvidar();
  await notas.cerrar(); // guarda antes la nota que se estuviera escribiendo
  // Un lector oculto puede emitir ubicaciones al volver a mostrarse y atribuir
  // su avance al libro siguiente. Cerrarlo también libera el EPUB en memoria.
  lector.cerrar();
  titulo.textContent = "";
  titulo.removeAttribute("title");
  progreso.textContent = "";
  verVista("biblioteca");
  await mostrarFichero();
  // El águila espera a que termine la entrada. Mientras tanto se pudo abrir un libro.
  void entrada.fin.then(() => {
    if (apertura || document.body.dataset.vista !== "biblioteca") return;
    if (historia.abierta) aguilaPendiente = true;
    else aguila.volar();
  });
  completarLosDatos();
}

// Los libros añadidos con versiones anteriores no tienen los datos de su ficha. Se leen mientras la
// biblioteca está a la vista: recorrer un EPUB entero haría ir a tirones la página que se esté leyendo.
let completando = false;
function completarLosDatos() {
  if (completando) return;
  completando = true;
  void completarFichas(leerDatos, () => !libroActual && !apertura)
    .catch(error => console.error("No se pudieron completar las fichas", error))
    .finally(() => { completando = false; });
}

/** Con `consulta`, el libro se abre solo para ver una nota: ella la muestra cuando ya está listo. */
async function abrirLibro(libroId: string, reabrir = false, consulta?: () => Promise<void>) {
  if (apertura) return;
  // Incluso al reabrir el mismo EPUB, cada apertura tiene su propio turno.
  const turno = apertura = Symbol();
  const estado = $("estado-libro");
  estado.hidden = true;
  try {
    await abrirEnLector(libroId, reabrir, turno, consulta);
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

async function abrirEnLector(libroId: string, reabrir: boolean, turno: symbol, consulta?: () => Promise<void>) {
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

  consultando = !!consulta;
  libroActual = libroId;
  titulo.textContent = libro.titulo;
  titulo.title = libro.titulo;
  // Foliate anuncia el primer porcentaje antes de terminar de inicializar la vista.
  // Hasta entonces el lector todavía no puede identificar el capítulo de la nota.
  busqueda.olvidarLibro();
  foto.olvidar();
  botonCapitulo.disabled = true;
  notas.actualizarPagina();
  verVista("lector");
  if (!consulta) await guardarLibroAbierto(libroId);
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
    if (consulta) await consulta().catch(() => undefined); // si falla, ya se avisa en pantalla
    else void revisarAvance().catch(error => console.error("No se pudo comparar el avance", error));
  } catch (error) {
    if (apertura !== turno) return;
    console.error(error);
    // Sin un documento que reciba el toque central tampoco habría cómo volver.
    // El mismo aviso de la biblioteca sirve para un EPUB que no se puede abrir. De consulta no se olvida
    // nada: el libro que se reabre al arrancar puede ser otro.
    if (!consulta) await olvidarLibroAbierto();
    throw new Error("No se pudo abrir el libro.");
  }
}

// «Volver al libro» desde Las notas: la nota de esa hoja, esté donde esté la app.
async function verNotaEscrita({ cuadernoId, libroId, enlaceId }: Vuelta) {
  historia.esconder(); // taparía el libro que se va a abrir
  await escritas.preparadas();
  const entrada = enlaceId ? await cargarNota(enlaceId) : undefined;
  const escrita = escritas.porCuaderno(cuadernoId);
  const id = entrada?.libroId ?? escrita?.libroId ?? libroId;
  if (!id || !await cargarLibro(id)) {
    await mostrarBiblioteca();
    $("estado-libro").textContent = "El libro de esa nota ya no está en este dispositivo. La hoja sigue en Las notas.";
    $("estado-libro").hidden = false;
    return;
  }
  const mostrar = async () => {
    if (entrada?.ancla) return notas.mostrarEnlace(entrada);
    if (enlaceId) return avisarEscritas("Ese enlace ya no tiene su nota en MI lector.");
    if (!escrita || !await notas.mostrarEscrita(escrita)) {
      avisarEscritas("Esa nota ya no está en MI lector. La hoja sigue en Las notas.");
    }
  };
  if (libroActual === id && !apertura) await mostrar();
  else await abrirLibro(id, false, mostrar);
}

// Al volver a la app se pregunta si se viene de Las notas y se trae lo que se haya escrito, también
// si se entró en ella por su cuenta. «focus» sirve con las dos apps a la vez en la pantalla.
let ultimaVuelta = 0;
async function alVolverALaApp() {
  if (document.hidden || !escritas.puedeEscribir || Date.now() - ultimaVuelta < 2000) return;
  ultimaVuelta = Date.now();
  void escritas.refrescar();
  // Android puede mostrar la app un instante antes de entregarle la petición.
  const vuelta = await escritas.recogerVuelta() ??
    await new Promise(r => setTimeout(r, 500)).then(() => escritas.recogerVuelta());
  if (vuelta) await verNotaEscrita(vuelta).catch(error => console.error("No se pudo volver a la nota", error));
}

// Compara con el lugar de lectura, no con la página que se esté consultando.
async function revisarAvance() {
  const id = libroActual;
  if (!id) return;
  const copias = (await estadoSync())?.copias ?? [];
  const otro = avanceDeOtro(copias, id, await dispositivo, lector.fraccionDeLectura);
  if (id !== libroActual) return;
  const aviso = $("aviso-avance");
  if (!otro || localStorage.getItem(CLAVE_AVANCE) === otro.clave) {
    aviso.hidden = true;
    return;
  }
  $("texto-avance").textContent = otro.texto;
  const cerrar = () => {
    localStorage.setItem(CLAVE_AVANCE, otro.clave);
    aviso.hidden = true;
  };
  $("btn-cerrar-avance").onclick = cerrar;
  $("btn-ir-avance").onclick = async () => {
    await notas.cerrarHojas();
    try {
      await lector.saltarAUbicacion(otro.progreso.cfi);
      cerrar();
    } catch (error) {
      console.error("No se pudo ir al lugar del otro dispositivo", error);
    }
  };
  aviso.hidden = false;
}

// "Añadir libro": abre el selector de archivos del sistema (se pueden elegir varios).
$("btn-abrir").addEventListener("click", () => selector.click());
selector.addEventListener("change", async () => {
  const archivos = Array.from(selector.files ?? []);
  selector.value = "";
  if (archivos.length === 0) return;
  const anadidos: string[] = [];
  const fallidos: string[] = [];
  for (const archivo of archivos) {
    try {
      anadidos.push((await anadirLibro(archivo, leerMetadatosYDatos)).libro.libroId);
    } catch (error) {
      console.error(`No se pudo añadir ${archivo.name}`, error);
      fallidos.push(archivo.name);
    }
  }
  biblioteca.buscador.verTodos(); // que lo recién añadido no quede tras un filtro
  const estado = $("estado-libro");
  estado.hidden = true;
  // Con un solo libro, se abre directamente; con varios, se muestra la biblioteca.
  // Si alguno falló, también: abrir otro libro taparía el aviso.
  if (anadidos.length === 1 && !fallidos.length) return abrirLibro(anadidos[0]);
  await mostrarBiblioteca();
  if (!fallidos.length) return;
  estado.textContent = `No se ${fallidos.length === 1 ? "pudo" : "pudieron"} leer ${fallidos.join(", ")}. ` +
    (fallidos.length === 1 ? "Puede estar dañado." : "Pueden estar dañados.");
  estado.hidden = false;
});

// Volver a la biblioteca: la próxima vez que abras la app empezará ahí.
async function salirDelLibro() {
  await olvidarLibroAbierto();
  await mostrarBiblioteca();
  void panelDrive.alSalir();
}
$("btn-biblioteca").addEventListener("click", () => void salirDelLibro());

// Atrás en Android: primero lo que esté abierto, luego el libro y al final la app.
void escucharAtras(() => {
  if (cerrarLoUltimo()) return true;
  if (document.body.dataset.vista !== "lector") return false;
  if (deLaHistoria && libroActual) void volverALaHistoria(libroActual);
  else void salirDelLibro();
  return true;
});

// Pasar página: botones, teclado y (dentro del libro) deslizar el dedo.
$("btn-anterior").addEventListener("click", () => lector.anterior());
$("btn-siguiente").addEventListener("click", () => lector.siguiente());
document.addEventListener("keydown", (ev) => {
  if (libroActual) lector.teclado(ev);
  else if (ev.key === "Escape" && !ev.defaultPrevented) cerrarLoUltimo();
});

// Pregunta a GitHub si hay una versión nueva. Va por su cuenta: no espera a que cargue ningún libro.
async function comprobarActualizaciones(version: string) {
  try {
    const nueva = await buscarActualizacion(version);
    if (nueva && localStorage.getItem(CLAVE_VERSION) !== nueva.version) {
      $("aviso-texto").textContent = `Hay una versión nueva: v${nueva.version}`;
      $("btn-descargar").addEventListener("click", () => abrirDescarga(nueva.url));
      $("btn-cerrar-aviso").addEventListener("click", () => {
        // Cerrado una vez, no insiste hasta la versión siguiente.
        localStorage.setItem(CLAVE_VERSION, nueva.version);
        $("aviso-version").hidden = true;
      });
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
  // Si la historia ya se abrió, los nombres que se recuperen aparecen en ella.
  void completarRecuerdos().then(() => historia.actualizar()).catch((error) => console.error("No se pudo recuperar qué libros se quitaron", error));

  const vuelta = await escritas.recogerVuelta();
  void escritas.refrescar();
  document.addEventListener("visibilitychange", () => void alVolverALaApp());
  window.addEventListener("focus", () => void alVolverALaApp());

  const abierto = await cargarLibroAbierto();
  // Android cerró la app con la cámara abierta: se vuelve a ese libro, donde iba, con su foto.
  const fotografiado = vuelta ? undefined : libroDeLaFoto();
  if (vuelta || fotografiado) entrada.quitar(true); // se vuelve a lo que se estaba haciendo
  if (vuelta) await verNotaEscrita(vuelta);
  else if (fotografiado && await cargarLibro(fotografiado)) {
    if (fotografiado === abierto) {
      await abrirLibro(abierto, true);
      if (libroActual === abierto) await foto.recuperar();
    } else await abrirLibro(fotografiado, false, () => foto.recuperar());
  }
  else if (abierto) await abrirLibro(abierto, true);
  else await mostrarBiblioteca();
}

// Si esta página es la ventana emergente que vuelve de Google (solo en navegador), no arranca la app.
let panelDrive: ReturnType<typeof montarPanelDrive>;
if (!reenviarSiEsRetorno()) {
  panelDrive = montarPanelDrive(async () => {
    if (!libroActual) return mostrarFichero();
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
    await revisarAvance();
  }, () => notas.hayEditor || !!apertura, async () => {
    if (notas.hayEditor) await notas.guardarPendiente();
    await lecturaEnCurso;
  }, (id, estado) => biblioteca.actualizarDescarga(id, estado), () => escritas.recibir());
  void arrancar().then(() => panelDrive.iniciar());
}

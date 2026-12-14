// Punto de entrada de la app: conecta la interfaz (index.html) con el lector,
// el almacén local, el sistema de actualizaciones y el panel de Google Drive.
import { getVersion } from "@tauri-apps/api/app";
import { Lector, type Ubicacion } from "./lector";
import { cargarPosicion, cargarUltimoLibro, guardarPosicion, guardarUltimoLibro } from "./almacen";
import { abrirDescarga, buscarActualizacion } from "./actualizaciones";
import { montarPanelDrive } from "./panel-drive";
import { reenviarSiEsRetorno } from "./retorno-oauth";

// Atajo para buscar elementos de la página por su id.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const zona = $("zona-lectura");
const selector = $<HTMLInputElement>("selector");
const titulo = $("titulo-libro");
const progreso = $("progreso");

let libroActual: string | null = null; // nombre del libro abierto

const lector = new Lector(zona, (ubicacion: Ubicacion) => {
  if (ubicacion.fraction !== undefined) {
    const capitulo = ubicacion.tocItem?.label ? ` · ${ubicacion.tocItem.label}` : "";
    progreso.textContent = `${Math.round(ubicacion.fraction * 100)} %${capitulo}`;
  }
  if (libroActual && ubicacion.cfi) guardarPosicion(libroActual, ubicacion.cfi);
});

async function abrirLibro(archivo: Blob, nombre: string) {
  try {
    libroActual = nombre;
    const posicion = await cargarPosicion(nombre);
    titulo.textContent = await lector.abrir(archivo, posicion);
  } catch (error) {
    console.error(error);
    libroActual = null;
    titulo.textContent = "";
    zona.innerHTML = `<div id="bienvenida"><p>No se pudo abrir el libro.</p><p class="tenue">${String(error)}</p></div>`;
  }
}

// Botón "Abrir EPUB": abre el selector de archivos del sistema.
$("btn-abrir").addEventListener("click", () => selector.click());
selector.addEventListener("change", async () => {
  const archivo = selector.files?.[0];
  if (!archivo) return;
  await guardarUltimoLibro({ nombre: archivo.name, archivo });
  await abrirLibro(archivo, archivo.name);
  selector.value = "";
});

// Pasar página: botones, teclado y (dentro del libro) deslizar el dedo.
$("btn-anterior").addEventListener("click", () => lector.anterior());
$("btn-siguiente").addEventListener("click", () => lector.siguiente());
document.addEventListener("keydown", (ev) => lector.teclado(ev));

// Al arrancar: mostrar la versión, reabrir el último libro y buscar actualizaciones.
async function arrancar() {
  // Fuera de Tauri (por ejemplo, probando en un navegador normal) no hay versión de app.
  const version = await getVersion().catch(() => "0.0.0");
  $("version").textContent = `v${version}`;

  const ultimo = await cargarUltimoLibro();
  if (ultimo) await abrirLibro(ultimo.archivo, ultimo.nombre);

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

// Si esta página es la ventana emergente que vuelve de Google (solo en navegador), no arranca la app.
if (!reenviarSiEsRetorno()) {
  montarPanelDrive();
  arrancar();
}

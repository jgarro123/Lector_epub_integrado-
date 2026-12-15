// Almacén local sobre IndexedDB (la base de datos que trae el navegador interno de la app).
// Es la "copia local" de la especificación: funciona sin internet y, desde la Fase 4,
// se sincronizará con el Drive. El esquema completo está en el draw.io (pestaña 6).
//
// Tablas ("almacenes de objetos"):
//   datos     clave → valor: id del dispositivo, sesión de Google, libro abierto…
//   libros    un registro por libro (sin el archivo, para que listar sea rápido)
//   archivos  el EPUB completo de cada libro
//   progreso  dónde va la lectura de cada libro
//   lecturas  días de lectura (libro + día + dispositivo), para «el registro» por años
//   notas     subrayados y notas (con índice por libro)
//   paletas   los 5 colores a mano de cada libro

import type { Sesion } from "./google";
import type { DiaDeLectura, Libro, Progreso } from "./core/modelo";
import type { Nota } from "./core/notas";
import type { Paleta } from "./core/paleta";

const BD = "mi-lector";
const VERSION_BD = 4; // v1 (0.1.x): datos · v2 (0.2.0): + libros, archivos, progreso · v3 (0.2.1): + lecturas · v4 (0.3.0): + notas, paletas

type Tabla = "datos" | "libros" | "archivos" | "progreso" | "lecturas" | "notas" | "paletas";

function abrirBD(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BD, VERSION_BD);
    // Se ejecuta al crear la base de datos o al subir de versión: crea solo lo que falte.
    peticion.onupgradeneeded = (ev) => {
      const bd = peticion.result;
      if (ev.oldVersion < 1) bd.createObjectStore("datos");
      if (ev.oldVersion < 2) {
        bd.createObjectStore("libros", { keyPath: "libroId" });
        bd.createObjectStore("archivos", { keyPath: "libroId" });
        bd.createObjectStore("progreso", { keyPath: "libroId" });
      }
      // La clave de un día de lectura es la combinación libro + día + dispositivo.
      if (ev.oldVersion < 3) bd.createObjectStore("lecturas", { keyPath: ["libroId", "dia", "dispositivoId"] });
      if (ev.oldVersion < 4) {
        // El índice "porLibro" permite pedir las notas de un libro sin recorrer todas.
        bd.createObjectStore("notas", { keyPath: "id" }).createIndex("porLibro", "libroId");
        bd.createObjectStore("paletas", { keyPath: "libroId" });
      }
    };
    peticion.onsuccess = () => {
      // Si otra pestaña o una versión nueva necesita la base de datos, la soltamos.
      peticion.result.onversionchange = () => peticion.result.close();
      resolver(peticion.result);
    };
    peticion.onerror = () => rechazar(peticion.error);
  });
}

// Abre la base de datos, ejecuta una operación y la cierra al terminar.
// Cerrar cada vez es barato y evita conexiones colgadas (por ejemplo, al migrar de versión).
async function operar<T>(
  tablas: Tabla[],
  modo: IDBTransactionMode,
  operacion: (tx: IDBTransaction) => IDBRequest | void,
): Promise<T> {
  const bd = await abrirBD();
  return new Promise<T>((resolver, rechazar) => {
    const tx = bd.transaction(tablas, modo);
    const peticion = operacion(tx);
    tx.oncomplete = () => {
      bd.close();
      resolver(peticion ? (peticion.result as T) : (undefined as T));
    };
    tx.onerror = () => {
      bd.close();
      rechazar(tx.error);
    };
  });
}

// --- Clave → valor (tabla "datos") ---
const leer = <T>(clave: string) =>
  operar<T | undefined>(["datos"], "readonly", (tx) => tx.objectStore("datos").get(clave));
const escribir = (clave: string, valor: unknown) =>
  operar<void>(["datos"], "readwrite", (tx) => void tx.objectStore("datos").put(valor, clave));
const borrar = (clave: string) =>
  operar<void>(["datos"], "readwrite", (tx) => void tx.objectStore("datos").delete(clave));

// --- Biblioteca ---

/** Guarda (o reemplaza) un libro junto con su archivo, en una sola operación. */
export const guardarLibro = (libro: Libro, archivo: Blob) =>
  operar<void>(["libros", "archivos"], "readwrite", (tx) => {
    tx.objectStore("libros").put(libro);
    tx.objectStore("archivos").put({ libroId: libro.libroId, epub: archivo });
  });

/** Actualiza solo la ficha de un libro (sin tocar su archivo). */
export const actualizarLibro = (libro: Libro) =>
  operar<void>(["libros"], "readwrite", (tx) => void tx.objectStore("libros").put(libro));

export const cargarLibro = (libroId: string) =>
  operar<Libro | undefined>(["libros"], "readonly", (tx) => tx.objectStore("libros").get(libroId));

export const listarLibros = () =>
  operar<Libro[]>(["libros"], "readonly", (tx) => tx.objectStore("libros").getAll());

export async function cargarArchivo(libroId: string): Promise<Blob | undefined> {
  const registro = await operar<{ epub: Blob } | undefined>(["archivos"], "readonly", (tx) =>
    tx.objectStore("archivos").get(libroId),
  );
  return registro?.epub;
}

/** Quita un libro de este dispositivo: su ficha, su archivo y su progreso.
 *  Sus días de lectura se conservan: son tu historia, aunque el libro ya no esté. */
export const borrarLibro = (libroId: string) =>
  operar<void>(["libros", "archivos", "progreso"], "readwrite", (tx) => {
    for (const tabla of ["libros", "archivos", "progreso"]) tx.objectStore(tabla).delete(libroId);
  });

// --- Progreso de lectura ---
export const guardarProgreso = (progreso: Progreso) =>
  operar<void>(["progreso"], "readwrite", (tx) => void tx.objectStore("progreso").put(progreso));

export const cargarProgreso = (libroId: string) =>
  operar<Progreso | undefined>(["progreso"], "readonly", (tx) => tx.objectStore("progreso").get(libroId));

export const listarProgresos = () =>
  operar<Progreso[]>(["progreso"], "readonly", (tx) => tx.objectStore("progreso").getAll());

// --- Días de lectura ---
export const guardarDiaDeLectura = (dia: DiaDeLectura) =>
  operar<void>(["lecturas"], "readwrite", (tx) => void tx.objectStore("lecturas").put(dia));

export const cargarDiaDeLectura = (libroId: string, dia: string, dispositivoId: string) =>
  operar<DiaDeLectura | undefined>(["lecturas"], "readonly", (tx) =>
    tx.objectStore("lecturas").get([libroId, dia, dispositivoId]),
  );

export const listarLecturas = () =>
  operar<DiaDeLectura[]>(["lecturas"], "readonly", (tx) => tx.objectStore("lecturas").getAll());

// --- Notas ---
export const guardarNota = (nota: Nota) =>
  operar<void>(["notas"], "readwrite", (tx) => void tx.objectStore("notas").put(nota));

export const cargarNota = (id: string) =>
  operar<Nota | undefined>(["notas"], "readonly", (tx) => tx.objectStore("notas").get(id));

/** Una nota por capítulo y un marcador por posición. La transacción evita
 * duplicados si dos ventanas los crean a la vez. Los subrayados sí se pueden repetir. */
export async function guardarSiFalta(nueva: Nota): Promise<Nota> {
  if (nueva.tipo !== "nota_capitulo" && nueva.tipo !== "marcador") throw new Error("Esta nota admite varias entradas.");
  let resultado = nueva;
  await operar<void>(["notas"], "readwrite", (tx) => {
    const tabla = tx.objectStore("notas");
    const peticion = tabla.index("porLibro").getAll(nueva.libroId);
    peticion.onsuccess = () => {
      const notas: Nota[] = peticion.result;
      const existente = notas.find((n) => !n.borrado && n.tipo === nueva.tipo && n.ancla?.cfi === nueva.ancla?.cfi);
      if (existente) resultado = existente;
      else tabla.add(nueva);
    };
  });
  return resultado;
}

/** Todas las notas de un libro, incluidas las borradas (el borrado es lógico). */
export const listarNotasDeLibro = (libroId: string) =>
  operar<Nota[]>(["notas"], "readonly", (tx) => tx.objectStore("notas").index("porLibro").getAll(libroId));

// --- Paletas ---
export const guardarPaleta = (paleta: Paleta) =>
  operar<void>(["paletas"], "readwrite", (tx) => void tx.objectStore("paletas").put(paleta));

export const cargarPaleta = (libroId: string) =>
  operar<Paleta | undefined>(["paletas"], "readonly", (tx) => tx.objectStore("paletas").get(libroId));

// --- Libro abierto (para reabrirlo al arrancar) ---
export const guardarLibroAbierto = (libroId: string) => escribir("libro-abierto", libroId);
export const cargarLibroAbierto = () => leer<string>("libro-abierto");
export const olvidarLibroAbierto = () => borrar("libro-abierto");

// --- Datos de la v0.1, solo para migrarlos (ver biblioteca.ts) ---
// En la v0.1 se guardaba un único libro con su nombre de archivo y la posición por nombre.
export interface LibroV01 {
  nombre: string;
  archivo: Blob;
}
export const cargarLibroV01 = () => leer<LibroV01>("ultimo-libro");
export const cargarPosicionV01 = (nombre: string) => leer<string>(`posicion:${nombre}`);
export async function borrarDatosV01(nombre: string): Promise<void> {
  await borrar("ultimo-libro");
  await borrar(`posicion:${nombre}`);
}

// --- Sesión de Google ---
// Las llaves de acceso a tu Drive se guardan SOLO aquí, en el almacén privado de la app en este
// dispositivo. Nunca van al repositorio ni a archivos del Drive.
export const guardarSesion = (sesion: Sesion) => escribir("sesion-google", sesion);
export const cargarSesion = () => leer<Sesion>("sesion-google");
export const borrarSesion = () => borrar("sesion-google");

// Identificador al azar de este dispositivo. Se crea la primera vez y no cambia nunca:
// cada dispositivo escribirá su propio archivo en el Drive (especificación §5).
export async function obtenerDispositivoId(): Promise<string> {
  const existente = await leer<string>("dispositivo-id");
  if (existente) return existente;
  const nuevo = crypto.randomUUID();
  await escribir("dispositivo-id", nuevo);
  return nuevo;
}

// Almacén local sobre IndexedDB (la base de datos que trae el navegador interno de la app).
// Las escrituras locales funcionan sin internet. La misma transacción las deja
// pendientes para Drive. Las descargas se aplican aparte en almacen-sync.ts.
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
import type { Escrita, EscritaPublicada, IndiceEscritas } from "./core/escritas";
import { fichaCompartida } from "./core/sincronizacion";
import { encolar } from "./cola-sync";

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
export async function operar<T>(
  tablas: Tabla[],
  modo: IDBTransactionMode,
  operacion: (tx: IDBTransaction) => IDBRequest | void,
): Promise<T> {
  const bd = await abrirBD();
  return new Promise<T>((resolver, rechazar) => {
    const tx = bd.transaction(tablas, modo);
    let peticion: IDBRequest | void;
    try {
      peticion = operacion(tx);
    } catch (error) {
      tx.abort();
      bd.close();
      rechazar(error);
      return;
    }
    tx.oncomplete = () => {
      bd.close();
      resolver(peticion ? (peticion.result as T) : (undefined as T));
    };
    tx.onabort = () => {
      bd.close();
      rechazar(tx.error ?? new Error("No se pudieron guardar los datos locales."));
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
  operar<void>(["libros", "archivos", "datos"], "readwrite", (tx) => {
    tx.objectStore("libros").put(libro);
    tx.objectStore("archivos").put({ libroId: libro.libroId, epub: archivo });
    tx.objectStore("datos").delete("quitado:" + libro.libroId);
    tx.objectStore("datos").delete(RECUERDO + libro.libroId); // vuelve a tener su ficha
    encolar(tx, { tipo: "biblioteca", fila: fichaCompartida(libro) });
  });

/** Actualiza solo la ficha de un libro (sin tocar su archivo). */
export const actualizarLibro = (libro: Libro) =>
  operar<void>(["libros", "datos"], "readwrite", (tx) => {
    tx.objectStore("libros").put(libro);
    encolar(tx, { tipo: "biblioteca", fila: fichaCompartida(libro) });
  });

/**
 * Cambia la ficha de un libro sobre lo que haya guardado en ese momento, en una sola transacción.
 * Leer los datos de un EPUB tarda, y entretanto pudo marcarse como terminado o llegar algo de Drive.
 * Si `cambiar` no devuelve nada, la ficha se queda como está.
 */
export async function cambiarLibro(
  libroId: string, cambiar: (libro: Libro) => Libro | undefined,
): Promise<Libro | undefined> {
  let resultado: Libro | undefined;
  await operar<void>(["libros", "datos"], "readwrite", (tx) => {
    const libros = tx.objectStore("libros");
    const consulta = libros.get(libroId);
    consulta.onsuccess = () => {
      const actual: Libro | undefined = consulta.result;
      const nuevo = actual && cambiar(actual);
      resultado = nuevo ?? actual;
      if (!nuevo) return;
      libros.put(nuevo);
      encolar(tx, { tipo: "biblioteca", fila: fichaCompartida(nuevo) });
    };
  });
  return resultado;
}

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
 *  Sus notas y sus días de lectura no se tocan, y se recuerda qué libro era y si estaba terminado:
 *  son tu historia, aunque el libro ya no esté. */
export const borrarLibro = (libroId: string) =>
  operar<void>(["libros", "archivos", "progreso", "datos"], "readwrite", (tx) => {
    const datos = tx.objectStore("datos");
    const libros = tx.objectStore("libros");
    const ficha = libros.get(libroId);
    ficha.onsuccess = () => {
      if (ficha.result) recordarLibro(datos, ficha.result);
      const { terminadoEn, marcaEn } = (ficha.result ?? {}) as Partial<Libro>;
      if (marcaEn) datos.put({ terminadoEn, marcaEn } satisfies MarcaTerminado, TERMINADO + libroId);
      libros.delete(libroId);
    };
    tx.objectStore("archivos").delete(libroId);
    tx.objectStore("progreso").delete(libroId);
    datos.put(libroId, "quitado:" + libroId);
    // Terminar un libro y quitarlo enseguida es lo normal: la marca aún debe llegar a los demás
    // dispositivos. Solo se descarta el envío si el EPUB no llegó a subirse, porque ya no está.
    const pendiente = datos.get("pendiente:biblioteca:" + libroId);
    pendiente.onsuccess = () => {
      if (!pendiente.result?.fila.driveFileId) datos.delete("pendiente:biblioteca:" + libroId);
    };
    datos.delete("pendiente:progreso:" + libroId);
  });

/** Quién era un libro que ya no está en este dispositivo. */
export type RecuerdoLibro = Pick<Libro, "libroId" | "titulo" | "autor" | "color" | "portada">;
export const RECUERDO = "recuerdo:";

/** Va en la misma transacción que quita la ficha: o pasan las dos cosas, o ninguna. */
export function recordarLibro(datos: IDBObjectStore, { libroId, titulo, autor, color, portada }: RecuerdoLibro) {
  datos.put({ libroId, titulo, autor, color, ...(portada && { portada }) } satisfies RecuerdoLibro, RECUERDO + libroId);
}

/** Los libros quitados de este dispositivo que se sabe cuáles eran. Los que tienen ficha no salen. */
export async function listarRecuerdos(): Promise<RecuerdoLibro[]> {
  let recuerdos: RecuerdoLibro[] = [];
  await operar<void>(["datos", "libros"], "readonly", (tx) => {
    const guardados = tx.objectStore("datos").getAll(IDBKeyRange.bound(RECUERDO, RECUERDO + "\uffff"));
    const fichas = tx.objectStore("libros").getAllKeys();
    fichas.onsuccess = () => {
      // Una versión anterior pudo volver a añadirlo sin borrar su recuerdo.
      const presentes = new Set(fichas.result.map(String));
      recuerdos = (guardados.result as RecuerdoLibro[]).filter((r) => !presentes.has(r.libroId));
    };
  });
  return recuerdos;
}

export type MarcaTerminado = Pick<Libro, "terminadoEn" | "marcaEn">;
const TERMINADO = "terminado:";
/** La marca de terminado de un libro que se quitó, para devolvérsela si se vuelve a añadir. */
export const cargarMarcaTerminado = (libroId: string) => leer<MarcaTerminado>(TERMINADO + libroId);

/** Cuántas veces se intentó leer los datos de cada EPUB sin conseguirlo. Solo de este dispositivo. */
const INTENTOS = "fichas-intentadas";
export const cargarIntentos = async () => (await leer<Record<string, number>>(INTENTOS)) ?? {};
export const guardarIntentos = (intentos: Record<string, number>) => escribir(INTENTOS, intentos);

// --- Progreso de lectura ---
export const guardarProgreso = (progreso: Progreso) =>
  operar<void>(["progreso", "datos"], "readwrite", (tx) => {
    tx.objectStore("progreso").put(progreso);
    encolar(tx, { tipo: "progreso", fila: progreso });
  });

export const cargarProgreso = (libroId: string) =>
  operar<Progreso | undefined>(["progreso"], "readonly", (tx) => tx.objectStore("progreso").get(libroId));

export const listarProgresos = () =>
  operar<Progreso[]>(["progreso"], "readonly", (tx) => tx.objectStore("progreso").getAll());

// --- Días de lectura ---
export const guardarDiaDeLectura = (dia: DiaDeLectura) =>
  operar<void>(["lecturas", "datos"], "readwrite", (tx) => {
    tx.objectStore("lecturas").put(dia);
    encolar(tx, { tipo: "lecturas", fila: dia });
  });

export const cargarDiaDeLectura = (libroId: string, dia: string, dispositivoId: string) =>
  operar<DiaDeLectura | undefined>(["lecturas"], "readonly", (tx) =>
    tx.objectStore("lecturas").get([libroId, dia, dispositivoId]),
  );

export const listarLecturas = () =>
  operar<DiaDeLectura[]>(["lecturas"], "readonly", (tx) => tx.objectStore("lecturas").getAll());

// --- Notas ---
export const guardarNota = (nota: Nota) =>
  operar<void>(["notas", "datos"], "readwrite", (tx) => {
    tx.objectStore("notas").put(nota);
    encolar(tx, { tipo: "notas", fila: nota });
  });

export const cargarNota = (id: string) =>
  operar<Nota | undefined>(["notas"], "readonly", (tx) => tx.objectStore("notas").get(id));

/** Una nota por capítulo y un marcador por posición. La transacción evita
 * duplicados si dos ventanas los crean a la vez. Los subrayados sí se pueden repetir. */
export async function guardarSiFalta(nueva: Nota): Promise<Nota> {
  if (nueva.tipo !== "nota_capitulo" && nueva.tipo !== "marcador") throw new Error("Esta nota admite varias entradas.");
  let resultado = nueva;
  await operar<void>(["notas", "datos"], "readwrite", (tx) => {
    const tabla = tx.objectStore("notas");
    const peticion = tabla.index("porLibro").getAll(nueva.libroId);
    peticion.onsuccess = () => {
      const notas: Nota[] = peticion.result;
      const existente = notas.find((n) => !n.borrado && n.tipo === nueva.tipo && n.ancla?.cfi === nueva.ancla?.cfi);
      if (existente) resultado = existente;
      else {
        tabla.add(nueva);
        encolar(tx, { tipo: "notas", fila: nueva });
      }
    };
  });
  return resultado;
}

/**
 * Lee las notas de un libro, incluidas las borradas, y guarda las que devuelva `decidir`, todo en la
 * misma operación: o quedan todas, o ninguna. Nadie puede cambiarlas entre la lectura y la escritura.
 */
export async function cambiarNotasDeLibro(libroId: string, decidir: (notas: Nota[]) => Nota[]): Promise<Nota[]> {
  let cambiadas: Nota[] = [];
  let fallo: unknown;
  await operar<void>(["notas", "datos"], "readwrite", (tx) => {
    const tabla = tx.objectStore("notas");
    const peticion = tabla.index("porLibro").getAll(libroId);
    peticion.onsuccess = () => {
      try {
        cambiadas = decidir(peticion.result);
        for (const nota of cambiadas) {
          tabla.put(nota);
          encolar(tx, { tipo: "notas", fila: nota });
        }
      } catch (error) {
        fallo = error;
        tx.abort();
      }
    };
  }).catch(error => { throw fallo ?? error; });
  return cambiadas;
}

/** Todas las notas de un libro, incluidas las borradas (el borrado es lógico). */
export const listarNotasDeLibro = (libroId: string) =>
  operar<Nota[]>(["notas"], "readonly", (tx) => tx.objectStore("notas").index("porLibro").getAll(libroId));

/** Todas las notas de todos los libros, incluidas las borradas. */
export const listarNotas = () =>
  operar<Nota[]>(["notas"], "readonly", (tx) => tx.objectStore("notas").getAll());

// --- Cuándo te encontró cada nota ---
// Solo sirve para no repetir en este dispositivo. No pasa por la cola: nunca viaja a Drive.
const VISTAS = "notas-vistas";
export const cargarVistas = async () => (await leer<Record<string, string>>(VISTAS)) ?? {};
export const anotarVista = (id: string, cuando: string) =>
  operar<void>(["datos"], "readwrite", (tx) => {
    const datos = tx.objectStore("datos");
    const consulta = datos.get(VISTAS);
    consulta.onsuccess = () => datos.put({ ...consulta.result, [id]: cuando }, VISTAS);
  });

// --- Paletas ---
export const guardarPaleta = (paleta: Paleta) =>
  operar<void>(["paletas", "datos"], "readwrite", (tx) => {
    tx.objectStore("paletas").put(paleta);
    encolar(tx, { tipo: "paletas", fila: paleta });
  });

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
export const borrarSesion = () => operar<void>(["datos"], "readwrite", tx => {
  tx.objectStore("datos").delete("sesion-google");
  tx.objectStore("datos").delete("sync-activa");
});

// Identificador al azar de este dispositivo. Se crea la primera vez y no cambia nunca:
// cada dispositivo escribirá su propio archivo en el Drive (especificación §5).
export async function obtenerDispositivoId(): Promise<string> {
  let id: string;
  await operar<void>(["datos"], "readwrite", tx => {
    const tabla = tx.objectStore("datos");
    const consulta = tabla.get("dispositivo-id");
    consulta.onsuccess = () => {
      id = consulta.result ?? crypto.randomUUID();
      if (!consulta.result) tabla.put(id, "dispositivo-id");
    };
  });
  return id!;
}

// --- Hojas escritas a mano (Las notas) ---
// Van en la tabla "datos" y no en tablas nuevas a propósito: subir VERSION_BD impediría volver a
// una versión anterior de la app, que ya no podría abrir ni los libros.
const ESCRITA = "escrita:";
const HOJA = "hoja-escrita:";

export const listarEscritas = () =>
  operar<Escrita[]>(["datos"], "readonly", (tx) =>
    tx.objectStore("datos").getAll(IDBKeyRange.bound(ESCRITA, ESCRITA + "\uffff")));

/** Guarda lo que se sabe de una hoja y sus imágenes nuevas, todo o nada. */
export const guardarEscrita = (escrita: Escrita, imagenes: ReadonlyMap<string, Blob> = new Map()) =>
  operar<void>(["datos"], "readwrite", (tx) => {
    const datos = tx.objectStore("datos");
    for (const [paginaId, imagen] of imagenes) datos.put(imagen, HOJA + paginaId);
    datos.put(escrita, ESCRITA + escrita.cuadernoId);
  });

export const cargarHoja = (paginaId: string) => leer<Blob>(HOJA + paginaId);

// --- Hojas a mano de otros dispositivos, recibidas por Drive ---
// Aparte de las propias: aquí manda lo que dice Las notas de esta tablet, y allí, la suya.
export interface IndiceRecibido {
  id: string; // el archivo de Drive
  modifiedTime?: string;
  indice: IndiceEscritas;
}
const RECIBIDO = "indice-escritas:";
const HOJA_RECIBIDA = "hoja-recibida:";
const PUBLICADAS = "escritas-publicadas";
const rango = (prefijo: string) => IDBKeyRange.bound(prefijo, prefijo + "\uffff");

export const listarRecibidos = () =>
  operar<IndiceRecibido[]>(["datos"], "readonly", (tx) => tx.objectStore("datos").getAll(rango(RECIBIDO)));
export const guardarRecibido = (recibido: IndiceRecibido) => escribir(RECIBIDO + recibido.id, recibido);

/** De qué páginas recibidas hay imagen y con qué marca. Solo mira las claves, sin cargar las imágenes. */
export async function hojasRecibidas(): Promise<Map<string, string>> {
  const claves = await operar<string[]>(["datos"], "readonly", (tx) => tx.objectStore("datos").getAllKeys(rango(HOJA_RECIBIDA)));
  return new Map(claves.map(c => c.slice(HOJA_RECIBIDA.length).split(":") as [string, string]));
}

/** Cambia la imagen de una página por la nueva. Hasta este momento se sigue viendo la anterior. */
export const guardarHojaRecibida = (paginaId: string, marca: string, imagen: Blob) =>
  operar<void>(["datos"], "readwrite", (tx) => {
    const datos = tx.objectStore("datos");
    datos.delete(rango(HOJA_RECIBIDA + paginaId + ":"));
    datos.put(imagen, HOJA_RECIBIDA + paginaId + ":" + marca);
  });
export const cargarHojaRecibida = async (paginaId: string) =>
  (await operar<Blob[]>(["datos"], "readonly", (tx) => tx.objectStore("datos").getAll(rango(HOJA_RECIBIDA + paginaId + ":"))))[0];

/** Lo último que este dispositivo publicó, para no repetirlo si nada cambió. */
export const cargarPublicadas = () => leer<EscritaPublicada[]>(PUBLICADAS);
export const guardarPublicadas = (registros: EscritaPublicada[]) => escribir(PUBLICADAS, registros);

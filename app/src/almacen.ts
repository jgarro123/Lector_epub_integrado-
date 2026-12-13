// Almacén local muy simple sobre IndexedDB (la base de datos que trae el navegador interno).
// v0.1: guarda el último libro abierto y la posición de lectura de cada libro.
// Más adelante esto se convertirá en la "copia local" de la especificación (SQLite + Drive).

const BD = "mi-lector";
const TABLA = "datos";

function abrirBD(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BD, 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore(TABLA);
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });
}

async function leer<T>(clave: string): Promise<T | undefined> {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const peticion = bd.transaction(TABLA).objectStore(TABLA).get(clave);
    peticion.onsuccess = () => resolver(peticion.result as T | undefined);
    peticion.onerror = () => rechazar(peticion.error);
  });
}

async function escribir(clave: string, valor: unknown): Promise<void> {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const tx = bd.transaction(TABLA, "readwrite");
    tx.objectStore(TABLA).put(valor, clave);
    tx.oncomplete = () => resolver();
    tx.onerror = () => rechazar(tx.error);
  });
}

export interface LibroGuardado {
  nombre: string; // nombre del archivo, sirve de identificador provisional
  archivo: Blob;
}

export const guardarUltimoLibro = (libro: LibroGuardado) => escribir("ultimo-libro", libro);
export const cargarUltimoLibro = () => leer<LibroGuardado>("ultimo-libro");
export const guardarPosicion = (nombre: string, cfi: string) => escribir(`posicion:${nombre}`, cfi);
export const cargarPosicion = (nombre: string) => leer<string>(`posicion:${nombre}`);

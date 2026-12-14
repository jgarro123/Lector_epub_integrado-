// Almacén local muy simple sobre IndexedDB (la base de datos que trae el navegador interno).
// Guarda el último libro abierto, la posición de lectura de cada libro y la sesión de Google.
// Más adelante esto se convertirá en la "copia local" de la especificación, sincronizada con Drive.

import type { Sesion } from "./google";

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

async function borrar(clave: string): Promise<void> {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const tx = bd.transaction(TABLA, "readwrite");
    tx.objectStore(TABLA).delete(clave);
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

// --- Sesión de Google ---
// Las llaves de acceso a tu Drive se guardan SOLO aquí, en el almacén privado de la app en este
// dispositivo. Nunca van al repositorio ni a archivos del Drive.
export const guardarSesion = (sesion: Sesion) => escribir("sesion-google", sesion);
export const cargarSesion = () => leer<Sesion>("sesion-google");
export const borrarSesion = () => borrar("sesion-google");

// Identificador al azar de este dispositivo. Se crea la primera vez y no cambia nunca:
// servirá para que cada dispositivo escriba su propio archivo en el Drive (ver especificación §5).
export async function obtenerDispositivoId(): Promise<string> {
  const existente = await leer<string>("dispositivo-id");
  if (existente) return existente;
  const nuevo = crypto.randomUUID();
  await escribir("dispositivo-id", nuevo);
  return nuevo;
}

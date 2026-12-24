// Estado privado del dispositivo. Solo los lotes de core/archivos-sync viajan a Drive.
// Usamos claves nuevas de "datos" para que la v0.3 conserve sus libros y sus notas.
import { operar, RECUERDO, recordarLibro } from "./almacen";
import { claveCambio, encolar, rangoPendientes, type Pendiente } from "./cola-sync";
import type { Copia } from "./core/archivos-sync";
import { combinarDatos, fichaCompartida, jsonEstable, type Resultado, type ConflictoNota, type FichaLibro } from "./core/sincronizacion";
import { editarNota, type Nota } from "./core/notas";

export interface CopiaLocal extends Copia {
  id: string;
  modifiedTime?: string;
}

export interface EstadoSync {
  copias: CopiaLocal[];
  avisos?: string[];
  conflictos: ConflictoNota[];
  ultima: string;
}

const tablas = ["datos", "libros", "progreso", "notas", "paletas", "lecturas"] as const;
const leer = <T>(clave: string) =>
  operar<T | undefined>(["datos"], "readonly", tx => tx.objectStore("datos").get(clave));

export const cuentaActiva = () => leer<string>("sync-activa");
export const estadoSync = () => leer<EstadoSync>("estado-sync");
export const cola = () => operar<Pendiente[]>(["datos"], "readonly", tx =>
  tx.objectStore("datos").getAll(rangoPendientes()));
export const hayPendientes = () => operar<number>(["datos"], "readonly", tx =>
  tx.objectStore("datos").count(rangoPendientes()));

export async function activarSync(cuenta: string, dispositivo: string) {
  if (!cuenta) throw new Error("Falta la cuenta de Drive.");
  let distinta = false;
  await operar<void>([...tablas], "readwrite", tx => {
    const datos = tx.objectStore("datos");
    const consulta = datos.get("cuenta-biblioteca");
    consulta.onsuccess = () => {
      // Desconectar quita los permisos, pero deja la biblioteca en el equipo.
      // Nunca enviar esa biblioteca a otra cuenta al volver a conectar.
      if (consulta.result && consulta.result !== cuenta) {
        distinta = true;
        return;
      }
      datos.put(cuenta, "sync-activa");
      if (consulta.result) return;
      datos.put(cuenta, "cuenta-biblioteca");
      // Primera conexión. Las versiones anteriores no llevaban una cola de cambios.
      for (const tabla of ["libros", "notas", "paletas", "lecturas", "progreso"] as const) {
        const cursor = tx.objectStore(tabla).openCursor();
        cursor.onsuccess = () => {
          const actual = cursor.result;
          if (!actual) return;
          const fila = actual.value;
          if (tabla === "libros") encolar(tx, { tipo: "biblioteca", fila: fichaCompartida(fila) }, false);
          else if (tabla === "paletas" || fila.dispositivoId === dispositivo || (tabla === "notas" && fila.version > 1)) {
            encolar(tx, { tipo: tabla, fila }, false);
          }
          actual.continue();
        };
      }
    };
  });
  if (distinta) throw new Error("Esta biblioteca ya está vinculada a otra cuenta. Vuelve a conectar la cuenta original.");
}

export async function confirmarCiclo(
  cuenta: string, estado: EstadoSync, vista: Resultado, enviados: Pendiente[],
) {
  const marcas = new Map(enviados.map(p => [p.clave, p.marca]));
  let aplicado = false;
  await operar<void>([...tablas], "readwrite", tx => {
    const datos = tx.objectStore("datos");
    const activa = datos.get("sync-activa");
    const quitados = datos.getAll(IDBKeyRange.bound("quitado:", "quitado:\uffff"));
    const actuales = datos.getAll(rangoPendientes());
    // Las tres consultas se ejecutan en orden dentro de la misma transacción.
    actuales.onsuccess = () => {
      if (activa.result !== cuenta) return;
      const ocultos = new Set<string>(quitados.result);
      const proteger = new Set<string>();
      for (const p of actuales.result as Pendiente[]) {
        if (marcas.get(p.clave) === p.marca) datos.delete(p.clave);
        else proteger.add(p.clave);
      }
      for (const fila of vista.biblioteca) {
        if (ocultos.has(fila.libroId) || proteger.has(claveCambio({ tipo: "biblioteca", fila }))) continue;
        const libros = tx.objectStore("libros");
        if (fila.borrado) {
          const previa = libros.get(fila.libroId);
          previa.onsuccess = () => {
            if (previa.result) recordarLibro(datos, previa.result);
            libros.delete(fila.libroId);
          };
          continue;
        }
        const local = libros.get(fila.libroId);
        local.onsuccess = () => {
          const portada = local.result?.portada;
          libros.put(portada ? { ...fila, portada } : fila);
        };
      }
      for (const fila of vista.progreso) {
        if (!ocultos.has(fila.libroId) && !proteger.has(claveCambio({ tipo: "progreso", fila }))) {
          tx.objectStore("progreso").put(fila);
        }
      }
      for (const fila of vista.notas) {
        if (!proteger.has(claveCambio({ tipo: "notas", fila }))) tx.objectStore("notas").put(fila);
      }
      for (const fila of vista.lecturas) {
        if (!proteger.has(claveCambio({ tipo: "lecturas", fila }))) tx.objectStore("lecturas").put(fila);
      }
      for (const fila of vista.paletas) {
        if (!proteger.has(claveCambio({ tipo: "paletas", fila }))) tx.objectStore("paletas").put(fila);
      }
      datos.put(estado, "estado-sync");
      aplicado = true;
    };
  });
  if (!aplicado) throw new Error("Se desconectó Drive. Tus cambios siguen guardados en el dispositivo.");
}

/**
 * Hasta la 0.12.0, quitar un libro borraba también cuál era. Si llegó a Drive, la última copia de su
 * ficha sigue en este dispositivo: de ahí salen su título, su autor y su color, sin usar internet. La
 * portada no viaja, así que esa no vuelve. No toca los recuerdos que ya hay.
 */
export async function completarRecuerdos() {
  await operar<void>(["datos"], "readwrite", tx => {
    const datos = tx.objectStore("datos");
    const quitados = datos.getAll(IDBKeyRange.bound("quitado:", "quitado:\uffff"));
    const recuerdos = datos.getAllKeys(IDBKeyRange.bound(RECUERDO, RECUERDO + "\uffff"));
    recuerdos.onsuccess = () => {
      const sabidos = new Set(recuerdos.result.map(String));
      const faltan = new Set((quitados.result as string[]).filter(id => !sabidos.has(RECUERDO + id)));
      if (!faltan.size) return; // lo normal: no hace falta leer las copias, que pesan
      const estado = datos.get("estado-sync");
      estado.onsuccess = () => {
        const fichas = ((estado.result as EstadoSync | undefined)?.copias ?? [])
          .flatMap(({ archivo }) => archivo.tipo === "biblioteca" ? archivo.registros : []);
        for (const ficha of combinarDatos({ biblioteca: fichas }).biblioteca) {
          if (faltan.has(ficha.libroId)) recordarLibro(datos, ficha);
        }
      };
    };
  });
}

// Descargar el EPUB de una ficha existente no crea una nueva alta en la cola.
export async function guardarDescarga(libroId: string, epub: Blob, portada?: Blob) {
  let guardado = false;
  await operar<void>(["libros", "archivos"], "readwrite", tx => {
    const libros = tx.objectStore("libros");
    const consulta = libros.get(libroId);
    consulta.onsuccess = () => {
      if (!consulta.result) return; // Se quitó el libro durante la descarga.
      tx.objectStore("archivos").put({ libroId, epub });
      if (portada) libros.put({ ...consulta.result, portada });
      guardado = true;
    };
  });
  if (!guardado) throw new Error("El libro se quitó durante la descarga.");
}

export const archivosLocales = () =>
  operar<IDBValidKey[]>(["archivos"], "readonly", tx => tx.objectStore("archivos").getAllKeys());

// Una sola instantánea. Por cada sincronización se consultan las claves, sin
// volver a cargar en memoria las portadas de los libros ya descargados.
export async function descargasPendientes() {
  const fichas: FichaLibro[] = [];
  await operar<void>(["datos", "libros", "archivos"], "readonly", tx => {
    const ocultos = tx.objectStore("datos").getAll(IDBKeyRange.bound("quitado:", "quitado:\uffff"));
    const archivos = tx.objectStore("archivos").getAllKeys();
    const libros = tx.objectStore("libros");
    const claves = libros.getAllKeys();
    claves.onsuccess = () => {
      const locales = new Set(archivos.result);
      const quitados = new Set<string>(ocultos.result);
      for (const id of claves.result) {
        if (locales.has(id) || quitados.has(String(id))) continue;
        const consulta = libros.get(id);
        consulta.onsuccess = () => {
          const ficha: FichaLibro = consulta.result;
          if (ficha.driveFileId && !ficha.borrado) fichas.push(ficha);
        };
      }
    };
  });
  return fichas;
}

/** Solo resolver si el conflicto y la versión que vio la persona siguen vigentes. */
export async function elegirVersion(nota: Nota) {
  let resuelta = false;
  await operar<void>(["datos", "notas"], "readwrite", tx => {
    const datos = tx.objectStore("datos");
    const estado = datos.get("estado-sync");
    const actual = tx.objectStore("notas").get(nota.id);
    actual.onsuccess = () => {
      const cache: EstadoSync | undefined = estado.result;
      const conflicto = cache?.conflictos.find(c => c.elegida.id === nota.id);
      if (!cache || !conflicto || actual.result?.version !== nota.version) return;
      const variantes = [conflicto.elegida, ...conflicto.alternativas].map(jsonEstable);
      if (!variantes.includes(jsonEstable(nota)) || !variantes.includes(jsonEstable(actual.result))) return;
      const fila = editarNota(nota, {});
      tx.objectStore("notas").put(fila);
      encolar(tx, { tipo: "notas", fila });
      cache.conflictos = cache.conflictos.filter(c => c !== conflicto);
      datos.put(cache, "estado-sync");
      resuelta = true;
    };
  });
  if (!resuelta) throw new Error("La nota cambió. Sincroniza de nuevo para ver su última versión.");
}

// Una ruta puede tener varios ids de Drive. Guardamos la fecha de cada copia
// válida por separado para no dejar de leer un duplicado ni confirmar un fallo.
import { ErrorSesionDrive, type ArchivoDrive, type Drive } from "./drive";
import type { CopiaLocal } from "./almacen-sync";
import type { Pendiente } from "./cola-sync";
import { descargasPendientes, leerCopia, VersionMasNueva, type Copia } from "./core/archivos-sync";
import { jsonEstable } from "./core/sincronizacion";
import type { Nota } from "./core/notas";

export function comprobarConexion(error: unknown) {
  // fetch rechaza la promesa con TypeError si se pierde la conexión. Un JSON
  // truncado, en cambio, produce SyntaxError y solo afecta a ese archivo.
  if (error instanceof TypeError || error instanceof ErrorSesionDrive) throw error;
}

const autor = (ruta: string) => ruta.slice(ruta.lastIndexOf("/") + 1, -5);
const identidad = (n: Nota) => JSON.stringify([n.libroId, n.creadoEn, n.dispositivoId]);

// Un registro puede ser válido por sí solo y contradecir el origen inmutable
// de una nota conocida. Aislar también ese caso antes de combinar la biblioteca.
function comprobarOrigen(origenes: Map<string, string>, copia: Copia) {
  if (copia.archivo.tipo !== "notas") return;
  const nuevos = new Map<string, string>();
  for (const nota of copia.archivo.registros) {
    const anterior = origenes.get(nota.id) ?? nuevos.get(nota.id);
    const actual = identidad(nota);
    if (anterior && anterior !== actual) throw new Error("El origen de una nota cambió.");
    nuevos.set(nota.id, actual);
  }
  for (const [id, valor] of nuevos) origenes.set(id, valor);
}

export async function actualizarCopias(
  drive: Pick<Drive, "leerJson">, inventario: ArchivoDrive[], anteriores: CopiaLocal[],
  dispositivo: string, pendientes: Pendiente[],
) {
  const guardadas = new Map(anteriores.map(c => [c.id, c]));
  const copias = new Map<string, CopiaLocal>();
  const porRuta = new Map<string, ArchivoDrive[]>();
  const bloqueadas = new Set<string>();
  const recrear = new Set<string>();
  const avisos: string[] = [];
  const nuevas = new Set<string>();
  const origenes = new Map<string, string>();
  const tipos = new Set<Copia["archivo"]["tipo"]>();
  for (const c of anteriores) comprobarOrigen(origenes, c);
  for (const p of pendientes) if (p.tipo === "notas") origenes.set(p.fila.id, identidad(p.fila));

  const archivos = descargasPendientes(inventario, {}).sort((a, b) =>
    Number(autor(b.name) === dispositivo) - Number(autor(a.name) === dispositivo) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = new Set<string>();
  const cambios: ArchivoDrive[] = [];
  for (const f of archivos) {
    if (!f.id || ids.has(f.id)) throw new Error("Drive entregó un inventario incompleto o repetido.");
    ids.add(f.id);
    if (!porRuta.has(f.name)) porRuta.set(f.name, []);
    porRuta.get(f.name)!.push(f);
    const previa = guardadas.get(f.id);
    if (previa?.ruta === f.name && f.modifiedTime && previa.modifiedTime === f.modifiedTime) copias.set(f.id, previa);
    else cambios.push(f);
  }

  let descargas = 0;
  // Leer por lotes, aplicar en orden estable incluso cuando la red responde al revés.
  for (let i = 0; i < cambios.length; i += 4) {
    const lote = cambios.slice(i, i + 4);
    const resultados = await Promise.allSettled(lote.map(async f => drive.leerJson(f.id)));
    for (const [j, resultado] of resultados.entries()) {
      const f = lote[j];
      try {
        if (resultado.status === "rejected") throw resultado.reason;
        const copia = leerCopia(f.name, resultado.value);
        comprobarOrigen(origenes, copia);
        copias.set(f.id, { ...copia, id: f.id, modifiedTime: f.modifiedTime });
        tipos.add(copia.archivo.tipo);
        descargas++;
      } catch (error) {
        if (resultado.status === "rejected") comprobarConexion(error);
        const previa = guardadas.get(f.id);
        if (previa?.ruta === f.name) copias.set(f.id, previa);
        const propio = autor(f.name) === dispositivo;
        if (propio) bloqueadas.add(f.name);
        if (error instanceof VersionMasNueva && !propio) nuevas.add(f.name);
        else {
          const motivo = error instanceof VersionMasNueva ? "Requiere una versión más nueva." :
            error instanceof SyntaxError ? "El JSON está dañado." :
            resultado.status === "rejected" ? "No se pudo leer." : "Los datos no coinciden con el formato esperado.";
          avisos.push(f.name + " · " + (propio ? "No se puede actualizar este archivo de tu equipo. " : "") + motivo);
        }
      }
    }
  }
  const vigentes = new Set([...copias.values()].map(c => c.ruta));
  const ausentes = new Set<string>();
  for (const previa of anteriores) {
    if (vigentes.has(previa.ruta) || ids.has(previa.id)) continue;
    // Si cambió el id y el reemplazo es ilegible, conservamos también la última copia buena.
    copias.set(previa.id, previa);
    if (porRuta.has(previa.ruta) || ausentes.has(previa.ruta)) continue;
    ausentes.add(previa.ruta);
    if (autor(previa.ruta) === dispositivo) recrear.add(previa.ruta);
    else avisos.push(previa.ruta + " · Falta en Drive. Se conserva la última copia recibida.");
  }

  const nombres = new Map<string, string>();
  for (const { archivo } of copias.values()) {
    if (archivo.tipo === "dispositivos") for (const d of archivo.registros) nombres.set(d.dispositivoId, d.nombre);
  }
  for (const ruta of nuevas) {
    const nombre = nombres.get(autor(ruta)) || "Otro dispositivo";
    avisos.push(ruta + " · " + nombre + " usa una versión más nueva de MI lector. Actualiza esta app para recibir sus cambios.");
  }
  // Tanto la cabecera del JSON como la copia de destino salen del id menor.
  const ordenadas = () => [...copias.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { copias, ordenadas, porRuta, recrear, bloqueadas, avisos, descargas, tipos };
}

export async function escribirCopia(
  drive: Pick<Drive, "crearJson" | "actualizarJson" | "leerJson" | "archivarDuplicado">,
  inventario: Awaited<ReturnType<typeof actualizarCopias>>, copia: Copia,
) {
  const { porRuta, copias, avisos, recrear } = inventario;
  const [destino, ...extras] = porRuta.get(copia.ruta) ?? [];
  const ref = destino
    ? await drive.actualizarJson(destino.id, copia.archivo)
    : await drive.crearJson(copia.ruta, copia.archivo);
  if (!ref?.id || ref.name !== copia.ruta || (destino && destino.id !== ref.id)) {
    throw new Error("Drive no confirmó el archivo esperado.");
  }
  if (extras.length) {
    // No retirar ninguna copia hasta verificar el contenido consolidado en Drive.
    const leida = await drive.leerJson(ref.id);
    if (jsonEstable(leida) !== jsonEstable(copia.archivo)) throw new Error("No se pudo verificar la copia combinada.");
  }
  if (recrear.delete(copia.ruta)) {
    for (const [id, previa] of copias) if (previa.ruta === copia.ruta) copias.delete(id);
  }
  copias.set(ref.id, { ...copia, id: ref.id, modifiedTime: ref.modifiedTime });
  const activas = [ref];
  for (const extra of extras) {
    try {
      await drive.archivarDuplicado(extra.id, copia.ruta);
      copias.delete(extra.id);
    } catch (error) {
      comprobarConexion(error);
      activas.push(extra);
      avisos.push(copia.ruta + " · No se pudo apartar un duplicado. Se reintentará.");
    }
  }
  porRuta.set(copia.ruta, activas);
}

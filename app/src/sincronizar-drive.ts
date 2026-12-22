// Transporte de la fase 4. El primer lote confirma los JSON. El segundo publica
// las fichas cuyos EPUB se pudieron subir, sin retener las notas durante la espera.
import type { Drive } from "./drive";
import { cargarArchivo, obtenerDispositivoId } from "./almacen";
import { activarSync, cola, confirmarCiclo, cuentaActiva, estadoSync, guardarDescarga } from "./almacen-sync";
import type { Pendiente } from "./cola-sync";
import { planificarSincronizacion } from "./core/archivos-sync";
import { actualizarCopias, comprobarConexion, escribirCopia } from "./inventario-sync";
import { calcularLibroId } from "./core/huella";
import { HuellaIncorrecta } from "./cola-descargas";
import { rutas } from "./core/rutas";
import type { Libro } from "./core/modelo";
import type { LeerMetadatos } from "./biblioteca";
import type { ConflictoNota, DatosCompartidos } from "./core/sincronizacion";

type Transporte = Pick<Drive, "buscar" | "leerJson" | "crearJson" | "actualizarJson" | "asegurarEpub" | "cuenta" | "archivarDuplicado">;
export interface Equipo { nombre: string; plataforma: string }

function rutaPendiente(cambio: Pendiente, dispositivo: string) {
  return cambio.tipo === "notas" ? rutas.notas(cambio.fila.libroId, dispositivo) : rutas[cambio.tipo](dispositivo);
}

function agrupar(cola: Pendiente[]): DatosCompartidos {
  const datos: DatosCompartidos = { biblioteca: [], progreso: [], notas: [], paletas: [], lecturas: [], dispositivos: [] };
  for (const cambio of cola) {
    switch (cambio.tipo) {
      case "biblioteca": datos.biblioteca.push(cambio.fila); break;
      // Algunas ubicaciones de la v0.3 tienen CFI exacto pero porcentaje NaN.
      // No se toca el CFI, el texto ni el tiempo leído al reparar la aproximación.
      case "progreso": {
        const p = cambio.fila;
        datos.progreso.push(Number.isFinite(p.porcentaje) ? p : { ...p, porcentaje: 0 });
        break;
      }
      case "notas": {
        const n = cambio.fila;
        datos.notas.push(n.ancla && !Number.isFinite(n.ancla.fraccion)
          ? { ...n, ancla: { ...n.ancla, fraccion: 0 } } : n);
        break;
      }
      case "paletas": datos.paletas.push(cambio.fila); break;
      case "lecturas": {
        const d = cambio.fila;
        datos.lecturas.push(Number.isFinite(d.desdeFraccion) && Number.isFinite(d.hastaFraccion)
          ? d : { ...d, desdeFraccion: 0, hastaFraccion: 0, tramoDesconocido: true });
        break;
      }
    }
  }
  return datos;
}

export async function sincronizarDrive(
  drive: Transporte, equipo: Equipo, activar = false, ahora = new Date(),
) {
  const dispositivoId = await obtenerDispositivoId();
  const cuenta = await drive.cuenta();
  if (activar) await activarSync(cuenta, dispositivoId);
  if (await cuentaActiva() !== cuenta) throw new Error("Activa la sincronización con la cuenta de esta biblioteca.");
  const [estado, cambios, inventario] = await Promise.all([estadoSync(), cola(), drive.buscar()]);
  const remoto = await actualizarCopias(drive, inventario, estado?.copias ?? [], dispositivoId, cambios);
  const { avisos, bloqueadas, recrear, tipos, descargas } = remoto;
  const escritoEn = ahora.toISOString();
  const copias = remoto.ordenadas();
  const propia = copias.find(c => c.ruta === rutas.dispositivo(dispositivoId));
  const registrarEquipo = !propia || (cambios.length && propia.archivo.escritoEn.slice(0, 10) !== escritoEn.slice(0, 10));
  const duplicados = [...remoto.porRuta].some(([ruta, refs]) =>
    refs.length > 1 && ruta.endsWith("/" + dispositivoId + ".json"));
  if (estado && !descargas && !cambios.length && !registrarEquipo && !avisos.length &&
      !estado.avisos?.length && !duplicados && !recrear.size) {
    return { descargas, subidas: 0, conflictos: estado.conflictos, bloqueadas: [], avisos, escritoEn, inventario };
  }

  const referencias = new Map<string, string>();
  for (const { archivo } of copias) {
    if (archivo.tipo !== "biblioteca") continue;
    for (const libro of archivo.registros) {
      if (libro.driveFileId && !libro.borrado) referencias.set(libro.libroId, libro.driveFileId);
    }
  }
  const listos: Pendiente[] = [];
  const epubs: Extract<Pendiente, { tipo: "biblioteca" }>[] = [];
  for (const cambio of cambios) {
    if (bloqueadas.has(rutaPendiente(cambio, dispositivoId))) continue;
    if (cambio.tipo === "biblioteca" && !cambio.fila.borrado && !cambio.fila.driveFileId) {
      const id = referencias.get(cambio.fila.libroId);
      if (!id) {
        epubs.push(cambio);
        continue;
      }
      cambio.fila.driveFileId = id;
    }
    listos.push(cambio);
  }

  let subidas = 0;
  let conflictos: ConflictoNota[] = [];
  async function confirmar(lote: Pendiente[], soloBiblioteca: boolean) {
    const pendientes = agrupar(lote);
    if (!soloBiblioteca && registrarEquipo) {
      pendientes.dispositivos.push({ dispositivoId, ...equipo, ultimaVez: escritoEn });
    }
    const plan = planificarSincronizacion({
      dispositivoId, escritoEn, pendientes, bloqueadas, recrear,
      copias: soloBiblioteca ? remoto.ordenadas().filter(c => c.archivo.tipo === "biblioteca") : copias,
    });
    for (const ruta of plan.bloqueadas) bloqueadas.add(ruta);
    for (const copia of plan.subidas) {
      try {
        await escribirCopia(drive, remoto, copia);
        subidas++;
      } catch (error) {
        comprobarConexion(error);
        bloqueadas.add(copia.ruta);
        avisos.push(copia.ruta + " · No se pudo actualizar este archivo de tu equipo. Se reintentará.");
      }
    }

    const aceptados = lote.filter(p => !bloqueadas.has(rutaPendiente(p, dispositivoId)));
    // Una marca más reciente en IndexedDB queda protegida incluso si se editó
    // durante la subida. El segundo lote nunca vuelve a aplicar las notas.
    const vista = plan.datos;
    if (!soloBiblioteca) conflictos = vista.conflictos;
    const aplicar = soloBiblioteca ? new Set(["biblioteca"]) : tipos;
    for (const p of aceptados) aplicar.add(p.tipo);
    if (!aplicar.has("biblioteca")) vista.biblioteca = [];
    if (!aplicar.has("notas")) vista.notas = [];
    if (!aplicar.has("paletas")) vista.paletas = [];
    if (!aplicar.has("lecturas")) vista.lecturas = [];
    if (!aplicar.has("progreso")) vista.progreso = [];
    await confirmarCiclo(cuenta, { copias: remoto.ordenadas(), conflictos, ultima: escritoEn, avisos }, vista, aceptados);
  }

  await confirmar(listos, false);
  if (epubs.length && !bloqueadas.has(rutas.biblioteca(dispositivoId))) {
    const publicados: Pendiente[] = [];
    for (const cambio of epubs) {
      const libro = cambio.fila;
      try {
        const epub = await cargarArchivo(libro.libroId);
        if (!epub) throw new Error("Falta el archivo local.");
        libro.driveFileId = await drive.asegurarEpub(libro, epub);
        if (!libro.driveFileId) throw new Error("Falta la confirmación del EPUB.");
        publicados.push(cambio);
      } catch (error) {
        comprobarConexion(error);
        avisos.push("No se pudo subir «" + libro.titulo + "». Se reintentará.");
      }
    }
    await confirmar(publicados, true);
  }
  return { descargas, subidas, conflictos, bloqueadas: [...bloqueadas], avisos, escritoEn, inventario };
}

export async function abrirDesdeDrive(
  drive: Pick<Drive, "cuenta" | "descargarEpub">, libro: Libro, metadatos: LeerMetadatos,
  signal?: AbortSignal,
) {
  const cuenta = await cuentaActiva();
  if (!cuenta || !libro.driveFileId) throw new Error("Conecta Drive y sincroniza para descargar este libro.");
  if (await drive.cuenta() !== cuenta) throw new Error("Vuelve a conectar la cuenta de esta biblioteca.");
  // Drive devuelve un Blob sin nombre. Foliate consulta la extensión del File
  // tanto al abrirlo por primera vez como al recuperarlo de IndexedDB.
  signal?.throwIfAborted();
  const blob = await drive.descargarEpub(libro.driveFileId, signal);
  signal?.throwIfAborted();
  const epub = new File([blob], libro.nombreArchivo || "libro.epub", { type: "application/epub+zip" });
  if (await calcularLibroId(epub) !== libro.libroId) throw new HuellaIncorrecta("El EPUB descargado no coincide con el libro.");
  signal?.throwIfAborted();
  const { portada } = await metadatos(epub);
  signal?.throwIfAborted();
  await guardarDescarga(libro.libroId, epub, portada);
  return epub;
}

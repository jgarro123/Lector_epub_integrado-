// Transporte de la fase 4. Las reglas de mezcla siguen en core para compartirlas
// con Claude. Aquí las llamadas de red siempre quedan fuera de las transacciones.
import type { ArchivoDrive, Drive } from "./drive";
import { cargarArchivo, obtenerDispositivoId } from "./almacen";
import { activarSync, cola, confirmarCiclo, cuentaActiva, estadoSync, guardarDescarga, type CopiaLocal } from "./almacen-sync";
import type { Pendiente } from "./cola-sync";
import { descargasPendientes, leerCopia, planificarSincronizacion } from "./core/archivos-sync";
import { calcularLibroId } from "./core/huella";
import { rutas } from "./core/rutas";
import type { Libro } from "./core/modelo";
import type { LeerMetadatos } from "./biblioteca";
import type { DatosCompartidos } from "./core/sincronizacion";

type Transporte = Pick<Drive, "buscar" | "leerJson" | "crearJson" | "actualizarJson" | "asegurarEpub" | "cuenta">;
export interface Equipo { nombre: string; plataforma: string }

async function actualizarCopias(drive: Transporte, inventario: ArchivoDrive[], anteriores: CopiaLocal[]) {
  const guardadas = new Map(anteriores.map(c => [c.id, c]));
  const vistas: Record<string, string> = {};
  const copias = new Map<string, CopiaLocal>();
  const porRuta = new Map<string, ArchivoDrive>();
  for (const f of descargasPendientes(inventario, {})) {
    if (!f.id || porRuta.has(f.name)) throw new Error("Hay archivos duplicados en Drive. Se detuvo la sincronización.");
    porRuta.set(f.name, f);
    const previa = guardadas.get(f.id);
    if (previa?.ruta === f.name && previa.modifiedTime && previa.modifiedTime === f.modifiedTime) {
      vistas[f.id] = previa.modifiedTime;
      copias.set(f.name, previa);
    }
  }
  const cambios = descargasPendientes(inventario, vistas);
  // Una restauración puede tener cientos de libros. Limitar las solicitudes en vuelo.
  for (let i = 0; i < cambios.length; i += 4) {
    await Promise.all(cambios.slice(i, i + 4).map(async f => {
      const copia = leerCopia(f.name, await drive.leerJson(f.id));
      copias.set(f.name, { ...copia, id: f.id, modifiedTime: f.modifiedTime });
    }));
  }
  // Las bajas legítimas vienen dentro del JSON. Una lista truncada no autoriza
  // crear un archivo homónimo ni resucitar notas de otra copia más antigua.
  if (anteriores.some(c => !porRuta.has(c.ruta))) throw new Error("Faltan archivos en Drive. Reintenta la sincronización.");
  const tipos = new Set(cambios.map(f => copias.get(f.name)!.archivo.tipo));
  return { copias, porRuta, descargas: cambios.length, tipos };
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
  const { copias, porRuta, descargas, tipos } = await actualizarCopias(drive, inventario, estado?.copias ?? []);
  const pendientes = agrupar(cambios);
  const escritoEn = ahora.toISOString();
  const propia = copias.get(rutas.dispositivo(dispositivoId))?.archivo;
  if (!propia || (cambios.length && propia.escritoEn.slice(0, 10) !== escritoEn.slice(0, 10))) {
    pendientes.dispositivos.push({ dispositivoId, ...equipo, ultimaVez: escritoEn });
  }
  if (estado && !descargas && !cambios.length && !pendientes.dispositivos.length) {
    return { descargas, subidas: 0, conflictos: estado.conflictos, bloqueadas: [], escritoEn };
  }

  // Solo publicamos una ficha cuando su EPUB ya existe. Si otro equipo lo
  // subió primero, su referencia basta. La huella es independiente del nombre.
  const referencias = new Map<string, string>();
  for (const { archivo } of copias.values()) {
    if (archivo.tipo !== "biblioteca") continue;
    for (const libro of archivo.registros) {
      if (libro.driveFileId && !libro.borrado) referencias.set(libro.libroId, libro.driveFileId);
    }
  }
  for (const libro of pendientes.biblioteca) {
    if (libro.borrado || libro.driveFileId) continue;
    const id = referencias.get(libro.libroId);
    if (id) libro.driveFileId = id;
    else {
      const epub = await cargarArchivo(libro.libroId);
      if (!epub) throw new Error("Falta el archivo local de un libro pendiente.");
      libro.driveFileId = await drive.asegurarEpub(libro, epub);
    }
  }

  const plan = planificarSincronizacion({ dispositivoId, escritoEn, copias: [...copias.values()], pendientes });
  for (const copia of plan.subidas) {
    const previa = porRuta.get(copia.ruta);
    const confirmada = previa
      ? await drive.actualizarJson(previa.id, copia.archivo)
      : await drive.crearJson(copia.ruta, copia.archivo);
    if (!confirmada.id || confirmada.name !== copia.ruta || (previa && previa.id !== confirmada.id)) {
      throw new Error("Drive no confirmó el archivo esperado.");
    }
    copias.set(copia.ruta, { ...copia, id: confirmada.id, modifiedTime: confirmada.modifiedTime });
  }

  // Si se cortó la red antes de llegar aquí no se confirmó nada localmente.
  // Al reintentar, el inventario permite reconocer lo que sí alcanzó a subir.
  const aceptados = cambios.filter(p =>
    p.tipo !== "notas" || !plan.bloqueadas.includes(rutas.notas(p.fila.libroId, dispositivoId)));
  const conflictos = plan.datos.conflictos;
  // Pasar página solo toca la posición y el día, sin reescribir la biblioteca,
  // sus miniaturas ni cada nota de cada libro.
  for (const p of cambios) tipos.add(p.tipo);
  const vista = plan.datos;
  if (!tipos.has("biblioteca")) vista.biblioteca = [];
  if (!tipos.has("notas")) vista.notas = [];
  if (!tipos.has("paletas")) vista.paletas = [];
  if (!tipos.has("lecturas")) vista.lecturas = [];
  if (!tipos.has("progreso")) vista.progreso = [];
  await confirmarCiclo(cuenta, { copias: [...copias.values()], conflictos, ultima: escritoEn }, vista, aceptados);
  return { descargas, subidas: plan.subidas.length, conflictos, bloqueadas: plan.bloqueadas, escritoEn };
}

export async function abrirDesdeDrive(
  drive: Pick<Drive, "cuenta" | "descargarEpub">, libro: Libro, metadatos: LeerMetadatos,
) {
  const cuenta = await cuentaActiva();
  if (!cuenta || !libro.driveFileId) throw new Error("Conecta Drive y sincroniza para descargar este libro.");
  if (await drive.cuenta() !== cuenta) throw new Error("Vuelve a conectar la cuenta de esta biblioteca.");
  // Drive devuelve un Blob sin nombre. Foliate consulta la extensión del File
  // tanto al abrirlo por primera vez como al recuperarlo de IndexedDB.
  const blob = await drive.descargarEpub(libro.driveFileId);
  const epub = new File([blob], libro.nombreArchivo || "libro.epub", { type: "application/epub+zip" });
  if (await calcularLibroId(epub) !== libro.libroId) throw new Error("El EPUB descargado no coincide con el libro.");
  const { portada } = await metadatos(epub);
  await guardarDescarga(libro.libroId, epub, portada);
  return epub;
}

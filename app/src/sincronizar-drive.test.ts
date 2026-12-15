// @vitest-environment node
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  borrarSesion, cargarArchivo, cargarLibro, cargarNota, cargarPaleta, cargarProgreso, guardarLibro,
  guardarNota, guardarPaleta, listarLecturas, obtenerDispositivoId, operar,
} from "./almacen";
import { activarSync, cola, cuentaActiva, elegirVersion, estadoSync, hayPendientes } from "./almacen-sync";
import { anadirLibro, quitarLibro, registrarLectura } from "./biblioteca";
import { cambiarNota, marcarPagina, quitarNota } from "./notas";
import { crearEntradaCuaderno, editarNota } from "./core/notas";
import { calcularLibroId } from "./core/huella";
import { abrirDesdeDrive, sincronizarDrive } from "./sincronizar-drive";
import type { ArchivoDrive } from "./drive";
import type { Libro } from "./core/modelo";

const pc = { nombre: "PC", plataforma: "escritorio" };
const movil = { nombre: "Móvil", plataforma: "android" };
const epub = new File(["contenido"], "uno.epub");
const meta = async () => ({ titulo: "Uno", autor: "Autora", portada: new Blob(["imagen"]) });
const fecha = new Date("2026-12-14T12:00:00Z");
const libroId = await calcularLibroId(epub);
const otraInstalacion = () => vi.stubGlobal("indexedDB", new IDBFactory());
beforeEach(() => { otraInstalacion(); });
afterEach(() => vi.unstubAllGlobals());

function nube() {
  const inventario = new Map<string, ArchivoDrive>();
  const archivos = new Map<string, unknown>();
  const escritos: string[] = [];
  const leidos: string[] = [];
  let numero = 0;
  function guardar(id: string, name: string, datos: unknown) {
    const referencia = { id, name, modifiedTime: String(++numero) };
    inventario.set(id, referencia);
    archivos.set(id, JSON.parse(JSON.stringify(datos)));
    escritos.push(name);
    return referencia;
  }
  const drive = {
    cuenta: async () => "cuenta",
    buscar: async () => [...inventario.values()],
    async leerJson<T>(id: string): Promise<T> {
      leidos.push(id);
      return structuredClone(archivos.get(id)) as T;
    },
    crearJson: async (nombre: string, datos: unknown) => guardar("f" + numero, nombre, datos),
    actualizarJson: async (id: string, datos: unknown) => guardar(id, inventario.get(id)!.name, datos),
    asegurarEpub: vi.fn(async () => "epub"),
    descargarEpub: vi.fn(async (): Promise<Blob> => epub),
  };
  return { drive, inventario, archivos, leidos, escritos };
}

async function poblar() {
  const dispositivoId = await obtenerDispositivoId();
  await anadirLibro(epub, meta, fecha);
  await registrarLectura(libroId, { cfi: "inicio", fraccion: 0.3 }, dispositivoId, fecha);
  const nota = crearEntradaCuaderno({ libroId, dispositivoId, id: "nota", ahora: fecha });
  await guardarNota(nota);
  const ancla = { cfi: "inicio", cita: "", fraccion: 0.3, prefijo: "", sufijo: "" };
  await marcarPagina(libroId, ancla, "I", dispositivoId);
  await marcarPagina(libroId, ancla, "I", dispositivoId);
  await guardarPaleta({ libroId, colores: ["#111111"], actualizadoEn: fecha.toISOString() });
  return nota;
}

describe("Fase 4 con dos IndexedDB y un Drive en memoria", () => {
  it("restaura todo en una instalación vacía, pide el EPUB al abrir y no reenvía los datos ajenos", async () => {
    const { drive, escritos, leidos } = nube();
    const nota = await poblar();
    expect(await hayPendientes()).toBe(6);
    await sincronizarDrive(drive, pc, true);
    expect(await hayPendientes()).toBe(0);
    expect(drive.asegurarEpub).toHaveBeenCalledTimes(1);
    expect(await (await cargarLibro(libroId))?.portada?.text()).toBe("imagen");
    const local = indexedDB;
    otraInstalacion();
    escritos.length = 0;
    const segundo = await sincronizarDrive(drive, movil, true);
    expect(segundo.descargas).toBe(6);
    expect(escritos).toEqual(["dispositivos/" + await obtenerDispositivoId() + ".json"]);
    expect(await cargarNota(nota.id)).toEqual(nota);
    expect((await cargarProgreso(libroId))?.porcentaje).toBe(30);
    expect((await cargarPaleta(libroId))?.colores).toEqual(["#111111"]);
    expect(await listarLecturas()).toHaveLength(1);
    expect(await cargarArchivo(libroId)).toBeUndefined();
    expect(drive.descargarEpub).not.toHaveBeenCalled();
    const descargado = await abrirDesdeDrive(drive, (await cargarLibro(libroId))!, meta);
    expect(descargado.name).toBe("uno.epub");
    expect(await (await cargarArchivo(libroId))?.text()).toBe("contenido");
    expect(await hayPendientes()).toBe(0);
    await cambiarNota("nota", { contenido: "Edición móvil" });
    await sincronizarDrive(drive, movil);
    expect(escritos[escritos.length - 1]).toBe("notas/" + libroId + "/" + await obtenerDispositivoId() + ".json");
    vi.stubGlobal("indexedDB", local);
    leidos.length = 0;
    await sincronizarDrive(drive, pc);
    expect(leidos).toHaveLength(2);
    expect((await cargarNota("nota"))?.contenido).toBe("Edición móvil");
    expect(await sincronizarDrive(drive, pc)).toMatchObject({ descargas: 0, subidas: 0 });
    expect(leidos).toHaveLength(2);
  });

  it("recupera los datos de una v0.3 sin cola, incluyendo bajas y sin copiar la sesión", async () => {
    const { drive, archivos } = nube();
    const dispositivoId = await obtenerDispositivoId();
    const anterior = { ...crearEntradaCuaderno({ libroId, dispositivoId }), borrado: true, version: 2 };
    await operar<void>(["datos", "notas"], "readwrite", tx => {
      tx.objectStore("datos").put({ privada: "solo-local" }, "sesion-google");
      tx.objectStore("notas").put(anterior);
    });
    expect(await hayPendientes()).toBe(0);
    await sincronizarDrive(drive, pc, true);
    expect(JSON.stringify([...archivos.values()])).not.toContain("solo-local");
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    expect(await cargarNota(anterior.id)).toEqual(anterior);
  });

  it("repara porcentajes NaN heredados sin perder la posición, el marcador ni los minutos", async () => {
    const { drive } = nube();
    const dispositivoId = await obtenerDispositivoId();
    const ubicacion = { libroId, dispositivoId, cfi: "exacto" };
    await operar<void>(["lecturas", "progreso"], "readwrite", tx => {
      tx.objectStore("lecturas").put({
        libroId, dispositivoId, dia: "2026-12-14", desdeFraccion: NaN, hastaFraccion: NaN,
        minutos: 8, actualizadoEn: fecha.toISOString(),
      });
      tx.objectStore("progreso").put({ ...ubicacion, porcentaje: NaN, leidoEn: fecha.toISOString() });
    });
    const ancla = { cfi: "ancla", cita: "cita", fraccion: NaN, prefijo: "", sufijo: "" };
    const marcador = await marcarPagina(libroId, ancla, "I", dispositivoId);
    await sincronizarDrive(drive, pc, true);
    expect((await listarLecturas())[0]).toMatchObject({ tramoDesconocido: true, minutos: 8 });
    expect((await cargarNota(marcador.id))?.ancla).toEqual({ ...ancla, fraccion: 0 });
    await registrarLectura(libroId, { cfi: "transitorio", fraccion: NaN }, dispositivoId, fecha);
    expect(await cargarProgreso(libroId)).toMatchObject({ cfi: "exacto", porcentaje: 0 });
    await registrarLectura(libroId, { cfi: "siguiente", fraccion: 0.32 }, dispositivoId, fecha);
    await sincronizarDrive(drive, pc);
    const [dia] = await listarLecturas();
    expect(dia).toMatchObject({ desdeFraccion: 0.32, hastaFraccion: 0.32, minutos: 8 });
    expect(dia.tramoDesconocido).toBeUndefined();
  });

  it("no confirma una edición hecha mientras se enviaba la anterior", async () => {
    const { drive } = nube();
    await poblar();
    const crear = drive.crearJson;
    drive.crearJson = async (nombre, datos) => {
      if (nombre.startsWith("notas/")) await cambiarNota("nota", { contenido: "durante el envío" });
      return crear(nombre, datos);
    };
    await sincronizarDrive(drive, pc, true);
    expect((await cargarNota("nota"))?.contenido).toBe("durante el envío");
    expect(await cola()).toHaveLength(1);
    await sincronizarDrive(drive, pc);
    expect(await hayPendientes()).toBe(0);
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    expect((await cargarNota("nota"))?.contenido).toBe("durante el envío");
  });

  it("si se pierde la respuesta, reintenta sin duplicar el JSON ni el EPUB ya publicados", async () => {
    const { drive, inventario } = nube();
    await poblar();
    const crear = drive.crearJson;
    drive.crearJson = async (nombre, datos) => {
      const ref = await crear(nombre, datos);
      if (nombre.startsWith("notas/")) throw new TypeError("sin red");
      return ref;
    };
    await expect(sincronizarDrive(drive, pc, true)).rejects.toThrow("sin red");
    expect(await hayPendientes()).toBe(6);
    expect(await estadoSync()).toBeUndefined();
    drive.crearJson = crear;
    await sincronizarDrive(drive, pc);
    expect(await hayPendientes()).toBe(0);
    expect(inventario.size).toBe(6);
    expect(drive.asegurarEpub).toHaveBeenCalledTimes(1);
  });

  it("el borrado de una nota llega, quitar el libro de este equipo no afecta al otro", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    const local = indexedDB;
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    await quitarNota("nota");
    await quitarLibro(libroId);
    await sincronizarDrive(drive, movil);
    expect(await cargarLibro(libroId)).toBeUndefined();
    expect(await cargarProgreso(libroId)).toBeUndefined();
    vi.stubGlobal("indexedDB", local);
    await sincronizarDrive(drive, pc);
    expect((await cargarNota("nota"))?.borrado).toBe(true);
    expect(await cargarLibro(libroId)).toBeDefined();
    expect(await listarLecturas()).toHaveLength(1);
  });

  it("conserva los conflictos tras recargar y permite decidir qué versión enviar", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    const local = indexedDB;
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    const tablet = indexedDB;
    const una = await cambiarNota("nota", { contenido: "móvil" });
    await sincronizarDrive(drive, movil);
    vi.stubGlobal("indexedDB", local);
    await cambiarNota("nota", { contenido: "PC" });
    await sincronizarDrive(drive, pc);
    expect((await estadoSync())?.conflictos).toHaveLength(1);
    await elegirVersion(una);
    await expect(elegirVersion(una)).rejects.toThrow(/cambió/);
    expect(await hayPendientes()).toBe(1);
    await sincronizarDrive(drive, pc);
    vi.stubGlobal("indexedDB", tablet);
    expect((await sincronizarDrive(drive, movil)).conflictos).toHaveLength(0);
    expect(await cargarNota("nota")).toMatchObject({ version: 3, contenido: "móvil" });
  });

  it("una colisión en la misma ruta queda pendiente hasta resolver el empate", async () => {
    const { drive, inventario, archivos } = nube();
    const nota = await poblar();
    await sincronizarDrive(drive, pc, true);
    const ref = [...inventario.values()].find(f => f.name.startsWith("notas/"))!;
    const archivo = archivos.get(ref.id) as { registros: typeof nota[] };
    const remota = editarNota(nota, { contenido: "otra copia" });
    await drive.actualizarJson(ref.id, { ...archivo, registros: [...archivo.registros.filter(n => n.id !== nota.id), remota] });
    await cambiarNota("nota", { contenido: "edición local" });
    expect((await sincronizarDrive(drive, pc)).bloqueadas).toEqual([ref.name]);
    expect(await hayPendientes()).toBe(1);
    await elegirVersion(remota);
    expect((await sincronizarDrive(drive, pc)).bloqueadas).toEqual([]);
    expect(await hayPendientes()).toBe(0);
  });

  it("una desconexión no autoriza cambiar la cuenta de esta biblioteca", async () => {
    const { drive, escritos } = nube();
    await activarSync("cuenta", await obtenerDispositivoId());
    await borrarSesion();
    await poblar();
    expect(await cuentaActiva()).toBeUndefined();
    drive.cuenta = async () => "otra";
    await expect(sincronizarDrive(drive, pc, true)).rejects.toThrow(/otra cuenta/);
    await expect(sincronizarDrive(drive, pc)).rejects.toThrow(/Activa/);
    expect(escritos).toEqual([]);
    expect(drive.asegurarEpub).not.toHaveBeenCalled();
  });

  it("rechaza JSON inválido o rutas repetidas antes de escribir o avanzar la caché", async () => {
    const { drive, inventario, escritos } = nube();
    await poblar();
    await drive.crearJson("notas/uno/otro.json", { schemaVersion: 100 });
    escritos.length = 0;
    await expect(sincronizarDrive(drive, pc, true)).rejects.toThrow(/incompatible/);
    inventario.set("extra", { name: "notas/uno/otro.json", id: "extra" });
    await expect(sincronizarDrive(drive, pc)).rejects.toThrow(/duplicados/);
    expect(escritos).toEqual([]);
    expect(await estadoSync()).toBeUndefined();
    expect(await hayPendientes()).toBe(6);
  });

  it("verifica la huella del EPUB antes de guardarlo y permite aportarlo localmente sin red", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    drive.descargarEpub.mockResolvedValue(new Blob(["otro"]));
    const libro = (await cargarLibro(libroId))!;
    await expect(abrirDesdeDrive(drive, libro, meta)).rejects.toThrow(/no coincide/);
    expect(await cargarArchivo(libroId)).toBeUndefined();
    await anadirLibro(epub, meta);
    expect(await (await cargarArchivo(libroId))?.text()).toBe("contenido");
    expect(await hayPendientes()).toBe(0);
  });

  it("dos importaciones del mismo EPUB en equipos distintos reutilizan la referencia remota", async () => {
    const { drive } = nube();
    const libro: Libro = {
      libroId, titulo: "Uno", autor: "A", nombreArchivo: "ejemplo.epub",
      tamano: epub.size, anadidoEn: fecha.toISOString(), schemaVersion: 1,
    };
    await guardarLibro(libro, epub);
    await sincronizarDrive(drive, pc, true);
    otraInstalacion();
    await guardarLibro({ ...libro, nombreArchivo: "renombrado.epub" }, epub);
    await sincronizarDrive(drive, movil, true);
    expect(drive.asegurarEpub).toHaveBeenCalledTimes(1);
    expect((await cargarLibro(libroId))?.driveFileId).toBe("epub");
  });
});

// @vitest-environment node
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  borrarSesion, cargarArchivo, cargarLibro, cargarNota, cargarPaleta, cargarProgreso, guardarLibro,
  guardarNota, guardarPaleta, listarLecturas, listarRecuerdos, obtenerDispositivoId, operar,
} from "./almacen";
import { activarSync, cola, completarRecuerdos, confirmarCiclo, cuentaActiva, elegirVersion, estadoSync, hayPendientes } from "./almacen-sync";
import { anadirLibro, marcarTerminado, quitarLibro, registrarLectura } from "./biblioteca";
import { cambiarNota, marcarPagina, quitarNota, recuperarNota } from "./notas";
import { crearEntradaCuaderno, editarNota } from "./core/notas";
import { calcularLibroId } from "./core/huella";
import { abrirDesdeDrive, sincronizarDrive } from "./sincronizar-drive";
import { ErrorSesionDrive, type ArchivoDrive } from "./drive";
import { alGuardarCambio } from "./cola-sync";
import { nombreRespaldo } from "./core/rutas";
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
    archivarDuplicado: vi.fn(async (id: string, ruta: string) => {
      const actual = inventario.get(id)!;
      inventario.set(id, { ...actual, name: nombreRespaldo(ruta, id) });
    }),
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

  it("terminar un libro y quitarlo enseguida avisa igual al otro dispositivo, que lo conserva", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    const local = indexedDB;
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    await marcarTerminado(libroId, true);
    await quitarLibro(libroId);
    await sincronizarDrive(drive, movil);
    expect(await cargarLibro(libroId)).toBeUndefined();
    vi.stubGlobal("indexedDB", local);
    await sincronizarDrive(drive, pc);
    expect(await cargarLibro(libroId)).toMatchObject({ terminadoEn: expect.any(String), titulo: "Uno" });
    expect(await cargarArchivo(libroId)).toBeDefined();
  });

  it("de un libro quitado con una versión anterior se recupera cuál era, sin internet", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    await quitarLibro(libroId);
    expect((await listarRecuerdos())[0].portada).toBeDefined();
    await completarRecuerdos();
    expect((await listarRecuerdos())[0].portada).toBeDefined(); // la copia, sin portada, no lo pisa
    // Hasta la 0.12.0, quitarlo no dejaba recuerdo.
    await operar<void>(["datos"], "readwrite", tx => void tx.objectStore("datos").delete("recuerdo:" + libroId));
    expect(await listarRecuerdos()).toEqual([]);
    await completarRecuerdos();
    expect(await listarRecuerdos()).toEqual([expect.objectContaining({ libroId, titulo: "Uno", autor: "Autora" })]);
    expect(await cargarLibro(libroId)).toBeUndefined(); // y no vuelve a la biblioteca
    expect(await listarLecturas()).toHaveLength(1);
    expect(await cargarNota("nota")).toBeDefined();
  });

  it("sin Drive, de un libro quitado hace tiempo no se inventa nada", async () => {
    await poblar();
    await quitarLibro(libroId);
    await operar<void>(["datos"], "readwrite", tx => void tx.objectStore("datos").delete("recuerdo:" + libroId));
    await completarRecuerdos();
    expect(await listarRecuerdos()).toEqual([]);
  });

  it("si la ficha se borra desde otro equipo, aquí se recuerda cuál era", async () => {
    await poblar();
    await activarSync("cuenta", await obtenerDispositivoId());
    const { portada: _portada, ...ficha } = (await cargarLibro(libroId))!;
    const datos = { biblioteca: [{ ...ficha, borrado: true }], progreso: [], notas: [], paletas: [], lecturas: [], dispositivos: [], conflictos: [] };
    await confirmarCiclo("cuenta", { copias: [], conflictos: [], ultima: "" }, datos, await cola());
    expect(await cargarLibro(libroId)).toBeUndefined();
    const [recuerdo] = await listarRecuerdos();
    expect(recuerdo).toMatchObject({ titulo: "Uno", autor: "Autora" });
    expect(await recuerdo.portada!.text()).toBe("imagen");
  });

  it("deshacer un borrado que ya viajó devuelve la nota también al otro dispositivo, sin conflicto", async () => {
    const { drive } = nube();
    await poblar();
    await sincronizarDrive(drive, pc, true);
    const local = indexedDB;
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    const tablet = indexedDB;
    const original = (await cargarNota("nota"))!;
    await quitarNota("nota");
    await sincronizarDrive(drive, movil);
    vi.stubGlobal("indexedDB", local);
    await sincronizarDrive(drive, pc);
    expect((await cargarNota("nota"))?.borrado).toBe(true);
    vi.stubGlobal("indexedDB", tablet);
    await recuperarNota("nota");
    await sincronizarDrive(drive, movil);
    vi.stubGlobal("indexedDB", local);
    await sincronizarDrive(drive, pc);
    expect(await cargarNota("nota")).toMatchObject({
      borrado: false, contenido: original.contenido, creadoEn: original.creadoEn, version: original.version + 2,
    });
    expect((await estadoSync())?.conflictos).toHaveLength(0);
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

  it("rechaza JSON inválido o duplicados ilegibles sin escribir en esa ruta ni avanzar su caché", async () => {
    const { drive, inventario, escritos } = nube();
    await poblar();
    await drive.crearJson("notas/uno/otro.json", { schemaVersion: 100 });
    escritos.length = 0;
    const primero = await sincronizarDrive(drive, pc, true);
    expect(primero.avisos.join(" ")).toMatch(/versión más nueva/);
    expect(escritos).not.toContain("notas/uno/otro.json");
    expect(escritos.some(n => n.startsWith("notas/"))).toBe(true);
    escritos.length = 0;
    inventario.set("extra", { name: "notas/uno/otro.json", id: "extra" });
    const segundo = await sincronizarDrive(drive, pc);
    expect(segundo.avisos.join(" ")).toContain("notas/uno/otro.json");
    expect(escritos).toEqual([]);
    expect((await estadoSync())?.copias.some(c => c.ruta === "notas/uno/otro.json")).toBe(false);
    expect(await hayPendientes()).toBe(0);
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

describe("Aislar fallos y espaciar la sincronización (004)", () => {
  function notas(dispositivoId: string, ...ids: string[]) {
    return {
      tipo: "notas", libroId, dispositivoId, schemaVersion: 1, escritoEn: fecha.toISOString(),
      registros: ids.map(id => crearEntradaCuaderno({ libroId, dispositivoId, id, ahora: fecha })),
    };
  }
  const ruta = (id: string) => "notas/" + libroId + "/" + id + ".json";

  it.each(["datos", "lectura", "formato", "ausente", "origen"])(
    "mantiene la última copia ajena buena y sigue recibiendo y enviando otras notas (%s)", async caso => {
      const { drive, inventario, leidos, escritos } = nube();
      const previa = notas("tablet", "guardada");
      const ref = await drive.crearJson(ruta("tablet"), previa);
      await sincronizarDrive(drive, pc, true);
      const id = await obtenerDispositivoId();
      const local = crearEntradaCuaderno({ libroId, dispositivoId: id, id: "local" });
      await guardarNota(local);
      await drive.crearJson(ruta("otro"), notas("otro", "otra"));
      if (caso === "ausente") inventario.delete(ref.id);
      else {
        const contenido = caso === "origen"
          ? { ...previa, registros: [{ ...previa.registros[0], creadoEn: "2026-12-13T00:00:00Z" }] }
          : caso === "formato" ? notas("incorrecto", "otra") : { ...previa, registros: [{}] };
        await drive.actualizarJson(ref.id, contenido);
        if (caso === "lectura") {
          const leer = drive.leerJson;
          drive.leerJson = async <T>(clave: string) => {
            const respuesta = await leer<T>(clave);
            if (clave === ref.id) throw new Error("lectura fallida");
            return respuesta;
          };
        }
      }
      escritos.length = 0;
      const ciclo = await sincronizarDrive(drive, pc);
      expect(ciclo.avisos.join(" ")).toContain(ruta("tablet"));
      expect((await estadoSync())?.avisos).toEqual(ciclo.avisos);
      expect((await estadoSync())?.copias.find(c => c.id === ref.id)?.modifiedTime).toBe(ref.modifiedTime);
      expect(await cargarNota("guardada")).toEqual(previa.registros[0]);
      expect(await cargarNota("otra")).toBeDefined();
      expect(escritos).toContain(ruta(id));
      expect(await hayPendientes()).toBe(0);
      leidos.length = 0;
      await sincronizarDrive(drive, pc);
      if (caso !== "ausente") expect(leidos).toContain(ref.id);
    });

  it.each(["archivo", "registro"])("el aviso de actualizar identifica al equipo en el mismo ciclo (%s)", async caso => {
    const { drive } = nube();
    const futura = notas("tablet", "a");
    if (caso === "archivo") futura.schemaVersion = 2;
    else futura.registros[0].schemaVersion = 2;
    const ref = await drive.crearJson(ruta("tablet"), futura);
    await drive.crearJson("dispositivos/tablet.json", {
      tipo: "dispositivos", dispositivoId: "tablet", schemaVersion: 1, escritoEn: fecha.toISOString(),
      registros: [{ dispositivoId: "tablet", nombre: "Tablet de casa", plataforma: "android", ultimaVez: fecha.toISOString() }],
    });
    const ciclo = await sincronizarDrive(drive, pc, true);
    expect(ciclo.avisos.join(" ")).toContain("Tablet de casa usa una versión más nueva de MI lector. Actualiza esta app");
    await drive.actualizarJson(ref.id, notas("tablet", "a"));
    expect((await sincronizarDrive(drive, pc)).avisos).toEqual([]);
    expect((await estadoSync())?.avisos).toEqual([]);
    expect(await cargarNota("a")).toBeDefined();
  });

  it("una copia propia ilegible bloquea solo su ruta, también si tiene un duplicado válido", async () => {
    const { drive, escritos } = nube();
    const id = await obtenerDispositivoId();
    await drive.crearJson(ruta(id), notas(id, "buena"));
    const corrupta = await drive.crearJson(ruta(id), { schemaVersion: 2 });
    await poblar();
    escritos.length = 0;
    const ciclo = await sincronizarDrive(drive, pc, true);
    expect(ciclo.bloqueadas).toContain(ruta(id));
    expect(ciclo.avisos.join(" ")).toContain("este archivo de tu equipo");
    expect(escritos).not.toContain(ruta(id));
    expect(escritos).toContain("progreso/" + id + ".json");
    expect((await cola()).map(p => p.tipo)).toEqual(["notas", "notas"]);
    expect(drive.archivarDuplicado).not.toHaveBeenCalled();
    await drive.actualizarJson(corrupta.id, notas(id, "recuperada"));
    await sincronizarDrive(drive, pc);
    expect(await hayPendientes()).toBe(0);
    expect(await cargarNota("buena")).toBeDefined();
    expect(await cargarNota("recuperada")).toBeDefined();
  });

  it("combina duplicados ajenos en la vista y conserva ambas fechas sin escribir en ellos", async () => {
    const { drive, escritos, leidos } = nube();
    await drive.crearJson(ruta("tablet"), notas("tablet", "primera"));
    await drive.crearJson(ruta("tablet"), notas("tablet", "segunda"));
    escritos.length = 0;
    await sincronizarDrive(drive, pc, true);
    expect(await cargarNota("primera")).toBeDefined();
    expect(await cargarNota("segunda")).toBeDefined();
    expect(escritos).not.toContain(ruta("tablet"));
    expect(drive.archivarDuplicado).not.toHaveBeenCalled();
    leidos.length = 0;
    await sincronizarDrive(drive, pc);
    expect(leidos).toEqual([]);
  });

  it("consolida en el id menor, verifica el contenido y solo entonces aparta la copia extra", async () => {
    const { drive, archivos, inventario } = nube();
    const id = await obtenerDispositivoId();
    const a = await drive.crearJson(ruta(id), notas(id, "a"));
    const b = await drive.crearJson(ruta(id), notas(id, "b"));
    drive.buscar = async () => [...inventario.values()].reverse();
    const actualizar = vi.spyOn(drive, "actualizarJson");
    const leer = vi.spyOn(drive, "leerJson");
    await sincronizarDrive(drive, pc, true);
    expect(actualizar).toHaveBeenCalledWith(a.id, expect.objectContaining({ registros: notas(id, "a", "b").registros }));
    expect(drive.archivarDuplicado).toHaveBeenCalledWith(b.id, ruta(id));
    const orden = leer.mock.invocationCallOrder;
    expect(orden[orden.length - 1]).toBeGreaterThan(actualizar.mock.invocationCallOrder[0]);
    expect(drive.archivarDuplicado.mock.invocationCallOrder[0]).toBeGreaterThan(orden[orden.length - 1]);
    expect(archivos.get(b.id)).toEqual(notas(id, "b"));
    expect((await drive.buscar()).filter(f => f.name === ruta(id))).toHaveLength(1);
    expect((await estadoSync())?.copias.filter(c => c.ruta === ruta(id))).toHaveLength(1);
    expect(inventario.get(b.id)?.name).toBe(nombreRespaldo(ruta(id), b.id));
    const siguiente = await sincronizarDrive(drive, pc);
    expect(siguiente).toMatchObject({ descargas: 0, subidas: 0, avisos: [] });
    expect(drive.archivarDuplicado).toHaveBeenCalledTimes(1);
  });

  it("una confirmación falsa no permite archivar duplicados ni vaciar los pendientes", async () => {
    const { drive } = nube();
    const id = await obtenerDispositivoId();
    await drive.crearJson(ruta(id), notas(id, "a"));
    await drive.crearJson(ruta(id), notas(id, "b"));
    await guardarNota(notas(id, "local").registros[0]);
    drive.actualizarJson = async clave => ({ id: clave, name: ruta(id), modifiedTime: "sin escritura" });
    const ciclo = await sincronizarDrive(drive, pc, true);
    expect(ciclo.bloqueadas).toContain(ruta(id));
    expect(drive.archivarDuplicado).not.toHaveBeenCalled();
    expect(await hayPendientes()).toBe(1);
  });

  it("recrea archivos propios desaparecidos, con o sin cambios locales", async () => {
    const { drive, inventario, archivos } = nube();
    const id = await obtenerDispositivoId();
    const anterior = await drive.crearJson(ruta(id), notas(id, "anterior"));
    await sincronizarDrive(drive, pc, true);
    inventario.clear();
    await guardarNota(notas(id, "local").registros[0]);
    await sincronizarDrive(drive, pc);
    const nuevo = [...inventario.values()].find(f => f.name === ruta(id))!;
    expect(nuevo.id).not.toBe(anterior.id);
    expect(archivos.get(nuevo.id)).toMatchObject({ registros: notas(id, "anterior", "local").registros });
    expect([...inventario.values()].some(f => f.name === "dispositivos/" + id + ".json")).toBe(true);
  });

  it("confirma las notas antes del EPUB, reintenta la ficha y conserva una edición hecha mientras tanto", async () => {
    const { drive, escritos } = nube();
    const nota = await poblar();
    drive.asegurarEpub.mockImplementationOnce(async () => {
      expect(escritos).toContain(ruta(nota.dispositivoId));
      expect((await cola()).map(x => x.tipo)).toEqual(["biblioteca"]);
      await cambiarNota(nota.id, { contenido: "sigo aquí" });
      throw new Error("falló la subida");
    });
    const ciclo = await sincronizarDrive(drive, pc, true);
    expect(ciclo.avisos).toContain("No se pudo subir «Uno». Se reintentará.");
    expect(escritos.some(n => n.startsWith("biblioteca/"))).toBe(false);
    expect(await hayPendientes()).toBe(2);
    const local = indexedDB;
    otraInstalacion();
    await sincronizarDrive(drive, movil, true);
    expect(await cargarNota(nota.id)).toEqual(nota);
    expect(await cargarLibro(libroId)).toBeUndefined();
    vi.stubGlobal("indexedDB", local);
    expect((await sincronizarDrive(drive, pc)).avisos).toEqual([]);
    expect((await cargarLibro(libroId))?.driveFileId).toBe("epub");
    expect((await cargarNota(nota.id))?.contenido).toBe("sigo aquí");
    expect(await hayPendientes()).toBe(0);
  });

  it("si falla uno de dos EPUB publica la otra ficha y solo reintenta el libro pendiente", async () => {
    const { drive } = nube();
    await anadirLibro(epub, meta, fecha);
    const segundo = new File(["otro contenido"], "dos.epub");
    const segundoId = await calcularLibroId(segundo);
    await anadirLibro(segundo, async () => ({ titulo: "Dos", autor: "Autora" }), fecha);
    drive.asegurarEpub = vi.fn(async (libro?: Libro) => {
      if (libro?.libroId === libroId) throw new Error("No se pudo iniciar la subida");
      return "epub-dos";
    });
    const ciclo = await sincronizarDrive(drive, pc, true);
    expect(ciclo.avisos).toEqual(["No se pudo subir «Uno». Se reintentará."]);
    expect((await cargarLibro(segundoId))?.driveFileId).toBe("epub-dos");
    expect(await cola()).toMatchObject([{ tipo: "biblioteca", fila: { libroId } }]);
    drive.asegurarEpub.mockResolvedValue("epub-uno");
    await sincronizarDrive(drive, pc);
    expect(drive.asegurarEpub).toHaveBeenCalledTimes(3);
    expect((await cargarLibro(libroId))?.driveFileId).toBe("epub-uno");
    expect(await hayPendientes()).toBe(0);
  });

  it("una sesión caducada durante la lectura detiene el ciclo sin confirmar ni escribir", async () => {
    const { drive, escritos } = nube();
    await poblar();
    await drive.crearJson(ruta("otro"), notas("otro", "a"));
    escritos.length = 0;
    drive.leerJson = async () => { throw new ErrorSesionDrive("Sesión caducada"); };
    await expect(sincronizarDrive(drive, pc, true)).rejects.toThrow(/Sesión/);
    expect(escritos).toEqual([]);
    expect(await estadoSync()).toBeUndefined();
    expect(await hayPendientes()).toBe(6);
  });

  it("solo notas, libros y paletas avisan al temporizador rápido", async () => {
    const avisar = vi.fn();
    const cancelar = alGuardarCambio(avisar);
    try {
      const id = await obtenerDispositivoId();
      await registrarLectura(libroId, { cfi: "pagina", fraccion: 0.4 }, id);
      expect(await hayPendientes()).toBe(2);
      expect(avisar).not.toHaveBeenCalled();
      await guardarNota(notas(id, "cambio").registros[0]);
      await anadirLibro(epub, meta);
      await guardarPaleta({ libroId, colores: ["#123456"], actualizadoEn: fecha.toISOString() });
      expect(avisar).toHaveBeenCalledTimes(3);
    } finally {
      cancelar();
    }
  });
});

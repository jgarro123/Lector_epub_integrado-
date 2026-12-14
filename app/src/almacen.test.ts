// @vitest-environment node
// (Entorno Node y no happy-dom: el Blob de happy-dom no sobrevive al clonado de IndexedDB; el de Node sí, igual que el del navegador real.)
// Pruebas unitarias del almacén local.
// "fake-indexeddb" imita en memoria la base de datos del navegador.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  cargarArchivo,
  cargarLibro,
  cargarProgreso,
  guardarLibro,
  guardarProgreso,
  listarLibros,
  obtenerDispositivoId,
} from "./almacen";
import { SCHEMA_VERSION, type Libro } from "./core/modelo";

const libro = (libroId: string): Libro => ({
  libroId,
  titulo: `Libro ${libroId}`,
  autor: "Autora",
  nombreArchivo: `${libroId}.epub`,
  tamano: 3,
  anadidoEn: "2026-12-13T00:00:00.000Z",
  schemaVersion: SCHEMA_VERSION,
});

beforeEach(
  () =>
    new Promise<void>((resolver) => {
      const peticion = indexedDB.deleteDatabase("mi-lector");
      peticion.onsuccess = () => resolver();
    }),
);

describe("almacén local", () => {
  it("guarda la ficha y el archivo por separado", async () => {
    await guardarLibro(libro("a"), new Blob(["EPUB"]));
    expect((await cargarLibro("a"))?.titulo).toBe("Libro a");
    expect(await (await cargarArchivo("a"))!.text()).toBe("EPUB");
  });

  it("lista todos los libros", async () => {
    await guardarLibro(libro("a"), new Blob(["1"]));
    await guardarLibro(libro("b"), new Blob(["2"]));
    expect((await listarLibros()).map((l) => l.libroId).sort()).toEqual(["a", "b"]);
  });

  it("el progreso más nuevo reemplaza al anterior", async () => {
    const base = { libroId: "c", porcentaje: 0, dispositivoId: "pc" };
    await guardarProgreso({ ...base, cfi: "epubcfi(/6/2)", leidoEn: "2026-12-13T10:00:00Z" });
    await guardarProgreso({ ...base, cfi: "epubcfi(/6/12)", leidoEn: "2026-12-13T11:00:00Z" });
    expect((await cargarProgreso("c"))?.cfi).toBe("epubcfi(/6/12)");
  });

  it("devuelve undefined para lo que no existe", async () => {
    expect(await cargarLibro("nunca")).toBeUndefined();
    expect(await cargarProgreso("nunca")).toBeUndefined();
  });

  it("el id del dispositivo se crea una vez y no cambia", async () => {
    const primero = await obtenerDispositivoId();
    expect(await obtenerDispositivoId()).toBe(primero);
  });
});

// @vitest-environment node
// (Entorno Node y no happy-dom: el Blob de happy-dom no sobrevive al clonado de IndexedDB; el de Node sí, igual que el del navegador real.)
// Pruebas de la biblioteca: añadir sin duplicar, ordenar, quitar, registrar la lectura
// y migrar el libro de la v0.1. La base de datos se imita en memoria con fake-indexeddb.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { anadirLibro, cargarBiblioteca, migrarDesdeV01, quitarLibro, registrarLectura } from "./biblioteca";
import {
  cargarArchivo,
  cargarLibroAbierto,
  cargarLibroV01,
  cargarProgreso,
  guardarLibroAbierto,
  listarLibros,
} from "./almacen";
import type { Metadatos } from "./core/modelo";

const metadatosFalsos = async (): Promise<Metadatos> => ({ titulo: "Pedro Páramo", autor: "Juan Rulfo" });
const sinMetadatos = async (): Promise<Metadatos> => ({ titulo: "", autor: "" });

// Cada prueba empieza con la base de datos vacía.
beforeEach(
  () =>
    new Promise<void>((resolver, rechazar) => {
      const peticion = indexedDB.deleteDatabase("mi-lector");
      peticion.onsuccess = () => resolver();
      peticion.onerror = () => rechazar(peticion.error);
    }),
);

describe("anadirLibro", () => {
  it("guarda la ficha con los metadatos y el archivo aparte", async () => {
    const archivo = new File(["contenido del epub"], "rulfo.epub");
    const { libro, yaExistia } = await anadirLibro(archivo, metadatosFalsos, new Date("2026-12-13T10:00:00Z"));

    expect(yaExistia).toBe(false);
    expect(libro.libroId).toMatch(/^[0-9a-f]{64}$/);
    expect(libro).toMatchObject({ titulo: "Pedro Páramo", autor: "Juan Rulfo", nombreArchivo: "rulfo.epub" });
    expect(await (await cargarArchivo(libro.libroId))!.text()).toBe("contenido del epub");
  });

  it("el mismo archivo con otro nombre no se duplica", async () => {
    await anadirLibro(new File(["mismo"], "a.epub"), metadatosFalsos);
    const segundo = await anadirLibro(new File(["mismo"], "copia de a.epub"), metadatosFalsos);

    expect(segundo.yaExistia).toBe(true);
    expect(await listarLibros()).toHaveLength(1);
  });

  it("sin título en el libro, usa el nombre del archivo", async () => {
    const { libro } = await anadirLibro(new File(["x"], "Mi novela.epub"), sinMetadatos);
    expect(libro.titulo).toBe("Mi novela");
  });
});

describe("cargarBiblioteca y registrarLectura", () => {
  it("el último libro leído sale primero, con su porcentaje", async () => {
    const a = await anadirLibro(new File(["A"], "a.epub"), metadatosFalsos, new Date("2026-12-01"));
    const b = await anadirLibro(new File(["B"], "b.epub"), metadatosFalsos, new Date("2026-12-02"));
    await registrarLectura(a.libro.libroId, { cfi: "epubcfi(/6/4)", fraccion: 0.42 }, "pc", new Date("2026-12-10"));

    const biblioteca = await cargarBiblioteca();
    expect(biblioteca.map((x) => x.libro.libroId)).toEqual([a.libro.libroId, b.libro.libroId]);
    expect(biblioteca[0].progreso?.porcentaje).toBe(42);
  });
});

describe("quitarLibro", () => {
  it("borra ficha, archivo y progreso, y deja de ser el libro abierto", async () => {
    const { libro } = await anadirLibro(new File(["Q"], "q.epub"), metadatosFalsos);
    await registrarLectura(libro.libroId, { cfi: "epubcfi(/6/2)" }, "pc");
    await guardarLibroAbierto(libro.libroId);

    await quitarLibro(libro.libroId);

    expect(await listarLibros()).toHaveLength(0);
    expect(await cargarArchivo(libro.libroId)).toBeUndefined();
    expect(await cargarProgreso(libro.libroId)).toBeUndefined();
    expect(await cargarLibroAbierto()).toBeUndefined();
  });
});

describe("migrarDesdeV01", () => {
  // Crea una base de datos exactamente como la dejaba la app 0.1.x (versión 1, solo "datos").
  function crearBaseV01(datos: Record<string, unknown>) {
    return new Promise<void>((resolver, rechazar) => {
      const peticion = indexedDB.open("mi-lector", 1);
      peticion.onupgradeneeded = () => peticion.result.createObjectStore("datos");
      peticion.onsuccess = () => {
        const bd = peticion.result;
        const tx = bd.transaction("datos", "readwrite");
        for (const [clave, valor] of Object.entries(datos)) tx.objectStore("datos").put(valor, clave);
        tx.oncomplete = () => {
          bd.close();
          resolver();
        };
      };
      peticion.onerror = () => rechazar(peticion.error);
    });
  }

  it("trae a la biblioteca el libro de la v0.1 con su posición, sin perder nada", async () => {
    await crearBaseV01({
      "dispositivo-id": "tablet-1",
      "ultimo-libro": { nombre: "viejo.epub", archivo: new Blob(["epub de la v0.1"]) },
      "posicion:viejo.epub": "epubcfi(/6/14!/4/2)",
    });

    expect(await migrarDesdeV01(metadatosFalsos, "tablet-1")).toBe(true);

    const [libro] = await listarLibros();
    expect(libro.titulo).toBe("Pedro Páramo");
    expect((await cargarProgreso(libro.libroId))?.cfi).toBe("epubcfi(/6/14!/4/2)");
    expect(await cargarLibroAbierto()).toBe(libro.libroId);
    expect(await cargarLibroV01()).toBeUndefined(); // lo viejo se borró

    // Una segunda vez ya no hay nada que migrar.
    expect(await migrarDesdeV01(metadatosFalsos, "tablet-1")).toBe(false);
  });

  it("sin datos de la v0.1, no hace nada", async () => {
    expect(await migrarDesdeV01(metadatosFalsos, "pc")).toBe(false);
    expect(await listarLibros()).toHaveLength(0);
  });
});

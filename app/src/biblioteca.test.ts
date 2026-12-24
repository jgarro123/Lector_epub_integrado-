// @vitest-environment node
// (Entorno Node y no happy-dom: el Blob de happy-dom no sobrevive al clonado de IndexedDB; el de Node sí, igual que el del navegador real.)
// Pruebas de la biblioteca: añadir sin duplicar, ordenar, quitar, registrar la lectura
// y migrar el libro de la v0.1. La base de datos se imita en memoria con fake-indexeddb.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  anadirLibro, cargarBiblioteca, cargarFicha, completarColores, completarFicha, completarFichas, marcarTerminado,
  migrarDesdeV01, quitarLibro, registrarLectura,
} from "./biblioteca";
import {
  cambiarLibro,
  cargarArchivo,
  cargarLibro,
  cargarLibroAbierto,
  cargarLibroV01,
  cargarProgreso,
  guardarLibroAbierto,
  guardarNota,
  listarLecturas,
  listarLibros,
  listarNotasDeLibro,
  listarRecuerdos,
  operar,
} from "./almacen";
import { crearEntradaCuaderno } from "./core/notas";
import { colorDesdeId } from "./core/color";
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

describe("días de lectura (para «el registro»)", () => {
  it("cada paso de página suma al día de hoy de ese libro en ese dispositivo", async () => {
    const { libro } = await anadirLibro(new File(["D"], "d.epub"), metadatosFalsos);
    await registrarLectura(libro.libroId, { cfi: "c1", fraccion: 0.1 }, "tablet", new Date("2026-12-14T20:00:00"));
    await registrarLectura(libro.libroId, { cfi: "c2", fraccion: 0.15 }, "tablet", new Date("2026-12-14T20:04:00"));
    await registrarLectura(libro.libroId, { cfi: "c3", fraccion: 0.2 }, "tablet", new Date("2026-12-15T09:00:00"));

    const dias = (await listarLecturas()).sort((a, b) => a.dia.localeCompare(b.dia));
    expect(dias.map((d) => d.dia)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(dias[0]).toMatchObject({ desdeFraccion: 0.1, hastaFraccion: 0.15, minutos: 4, dispositivoId: "tablet" });
  });

  it("quitar un libro conserva sus días de lectura: son historia", async () => {
    const { libro } = await anadirLibro(new File(["H"], "h.epub"), metadatosFalsos);
    await registrarLectura(libro.libroId, { cfi: "c", fraccion: 0.5 }, "pc");
    await quitarLibro(libro.libroId);
    expect(await listarLecturas()).toHaveLength(1);
  });
});

describe("color de los libros", () => {
  it("sin portada, el libro recibe un color estable derivado de su huella", async () => {
    const { libro } = await anadirLibro(new File(["C"], "c.epub"), metadatosFalsos);
    expect(libro.color).toBe(colorDesdeId(libro.libroId));
  });

  it("con portada, usa el color que da la portada", async () => {
    const { libro } = await anadirLibro(new File(["P"], "p.epub"), async () => ({
      titulo: "T",
      autor: "",
      color: "#7a4fb5",
    }));
    expect(libro.color).toBe("#7a4fb5");
  });

  it("completarColores da color a los libros que no lo tenían (los de la v0.2.0)", async () => {
    const { libro } = await anadirLibro(new File(["V"], "v.epub"), metadatosFalsos);
    const { actualizarLibro } = await import("./almacen");
    await actualizarLibro({ ...libro, color: undefined, portada: new Blob(["img"]) });

    await completarColores(async () => "#123456");
    expect((await listarLibros())[0].color).toBe("#123456");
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

  it("recuerda qué libro era, con su portada, hasta que se vuelve a añadir", async () => {
    const conPortada = async () => ({ titulo: "Pedro Páramo", autor: "Juan Rulfo", color: "#7a4fb5", portada: new Blob(["img"]) });
    const { libro } = await anadirLibro(new File(["R"], "r.epub"), conPortada);
    const otro = await anadirLibro(new File(["S"], "s.epub"), sinMetadatos);
    expect(await listarRecuerdos()).toEqual([]);

    await quitarLibro(libro.libroId);
    await quitarLibro(libro.libroId); // repetirlo no borra lo que se sabía
    const [recuerdo, ...mas] = await listarRecuerdos();
    expect(mas).toEqual([]);
    expect(recuerdo).toMatchObject({ libroId: libro.libroId, titulo: "Pedro Páramo", autor: "Juan Rulfo", color: "#7a4fb5" });
    expect(await recuerdo.portada!.text()).toBe("img");
    expect(Object.keys(recuerdo).sort()).toEqual(["autor", "color", "libroId", "portada", "titulo"]);
    expect((await listarLibros()).map(l => l.libroId)).toEqual([otro.libro.libroId]);

    await anadirLibro(new File(["R"], "r.epub"), conPortada);
    expect(await listarRecuerdos()).toEqual([]);
    expect(await cargarLibro(libro.libroId)).toMatchObject({ titulo: "Pedro Páramo" });
  });

  it("un libro que tiene ficha nunca sale como recuerdo, aunque una versión anterior dejara los dos", async () => {
    const { libro } = await anadirLibro(new File(["A"], "a.epub"), metadatosFalsos);
    await operar<void>(["datos"], "readwrite", (tx) =>
      void tx.objectStore("datos").put({ libroId: libro.libroId, titulo: "Viejo", autor: "" }, "recuerdo:" + libro.libroId));
    expect(await listarRecuerdos()).toEqual([]);
  });
});

describe("terminar un libro", () => {
  it("pone y quita la marca, con el día en que se llegó al final", async () => {
    const { libro } = await anadirLibro(new File(["T"], "t.epub"), metadatosFalsos);
    await registrarLectura(libro.libroId, { cfi: "fin", fraccion: 1 }, "pc", new Date("2026-12-10T20:00:00"));
    await marcarTerminado(libro.libroId, true, new Date("2026-12-20T09:00:00"));
    expect(await cargarLibro(libro.libroId)).toMatchObject({ terminadoEn: "2026-12-10", titulo: "Pedro Páramo" });
    const ficha = await cargarFicha(libro.libroId, () => false, new Date("2026-12-20T10:00:00"));
    expect(ficha?.experiencia).toMatchObject({ estado: "terminado", porcentaje: 100, dias: 1 });

    await marcarTerminado(libro.libroId, false, new Date("2026-12-21T09:00:00"));
    expect((await cargarLibro(libro.libroId))?.terminadoEn).toBeNull();
  });

  it("quitar el libro conserva sus notas y, al volver a añadirlo, sigue terminado", async () => {
    const { libro } = await anadirLibro(new File(["N"], "n.epub"), metadatosFalsos);
    await guardarNota(crearEntradaCuaderno({ libroId: libro.libroId, dispositivoId: "pc" }));
    await marcarTerminado(libro.libroId, true);
    await quitarLibro(libro.libroId);
    expect(await listarNotasDeLibro(libro.libroId)).toHaveLength(1);
    const { libro: otraVez } = await anadirLibro(new File(["N"], "n.epub"), metadatosFalsos);
    expect(otraVez.terminadoEn).toMatch(/^\d{4}-\d\d-\d\d$/);
  });
});

describe("los datos de la ficha", () => {
  const datos = { editorial: "Editorial" };

  it("se guardan al añadir el libro", async () => {
    const { libro } = await anadirLibro(new File(["D"], "d.epub"), async () => ({ titulo: "T", autor: "", datos }));
    expect((await cargarLibro(libro.libroId))?.datos).toEqual(datos);
  });

  it("completan los libros antiguos sin pisar lo que cambió mientras se leía el EPUB", async () => {
    const { libro } = await anadirLibro(new File(["L"], "l.epub"), metadatosFalsos);
    await completarFichas(async () => {
      await marcarTerminado(libro.libroId, true);
      return datos;
    }, () => true);
    expect(await cargarLibro(libro.libroId)).toMatchObject({ datos, terminadoEn: expect.any(String) });
    // Ya completa, no se vuelve a leer.
    expect(await completarFicha(libro.libroId, async () => { throw new Error("no debía leerlo"); })).toBe(false);
  });

  it("espera si se abre un libro y deja de insistir con un EPUB que no se puede leer", async () => {
    const { libro } = await anadirLibro(new File(["M"], "m.epub"), metadatosFalsos);
    let lecturas = 0;
    const falla = async () => { lecturas++; throw new Error("dañado"); };
    await completarFichas(falla, () => false);
    expect(lecturas).toBe(0);
    for (let i = 0; i < 5; i++) await completarFichas(falla, () => true);
    expect(lecturas).toBe(3);
    // Si la persona abre su ficha, sí se vuelve a probar.
    expect(await completarFicha(libro.libroId, async () => datos)).toBe(true);
  });

  it("no hay nada que cambiar en un libro que ya no está", async () => {
    expect(await cambiarLibro("nadie", l => l)).toBeUndefined();
    expect(await cargarFicha("nadie", () => false)).toBeUndefined();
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

// Pruebas unitarias del almacén local.
// "fake-indexeddb" imita en memoria la base de datos del navegador.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { cargarPosicion, cargarUltimoLibro, guardarPosicion, guardarUltimoLibro } from "./almacen";

describe("almacén local", () => {
  it("guarda y recupera la posición de cada libro por separado", async () => {
    await guardarPosicion("a.epub", "epubcfi(/6/4!/4/2)");
    await guardarPosicion("b.epub", "epubcfi(/6/8!/4/10)");
    expect(await cargarPosicion("a.epub")).toBe("epubcfi(/6/4!/4/2)");
    expect(await cargarPosicion("b.epub")).toBe("epubcfi(/6/8!/4/10)");
  });

  it("devuelve undefined para un libro sin posición guardada", async () => {
    expect(await cargarPosicion("nunca-abierto.epub")).toBeUndefined();
  });

  it("la última posición guardada reemplaza a la anterior", async () => {
    await guardarPosicion("c.epub", "epubcfi(/6/2)");
    await guardarPosicion("c.epub", "epubcfi(/6/12)");
    expect(await cargarPosicion("c.epub")).toBe("epubcfi(/6/12)");
  });

  it("recuerda el último libro abierto", async () => {
    await guardarUltimoLibro({ nombre: "novela.epub", archivo: new Blob(["contenido"]) });
    const libro = await cargarUltimoLibro();
    expect(libro?.nombre).toBe("novela.epub");
  });
});

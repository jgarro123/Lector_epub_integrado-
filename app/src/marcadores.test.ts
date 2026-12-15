import { describe, expect, it } from "vitest";
import { crearMarcador } from "./core/notas";
import { marcadorEnPagina } from "./marcadores";

const marcador = crearMarcador({
  libroId: "L", dispositivoId: "tablet", capitulo: "Inicio",
  ancla: { cfi: "epubcfi(/6/2!/4/4/1:40)", fraccion: 0.1, cita: "", prefijo: "", sufijo: "" },
});

describe("marcadorEnPagina", () => {
  it("el límite entre páginas pertenece solo a la página que empieza allí", () => {
    expect(marcadorEnPagina([marcador], "epubcfi(/6/2!/4/4,/1:0,/1:40)")).toBeUndefined();
    expect(marcadorEnPagina([marcador], "epubcfi(/6/2!/4/4,/1:40,/1:78)")).toBe(marcador);
  });

  it("reconoce el lugar después de repaginar y distingue secciones con el mismo párrafo", () => {
    expect(marcadorEnPagina([marcador], "epubcfi(/6/2!/4,/4/1:15,/6/1:30)")).toBe(marcador);
    expect(marcadorEnPagina([marcador], "epubcfi(/6/4!/4,/4/1:15,/6/1:30)")).toBeUndefined();
  });
});

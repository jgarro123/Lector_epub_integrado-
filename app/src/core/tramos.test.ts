import { describe, expect, it } from "vitest";
import type { EnlaceEscrito, PaginaEscrita } from "./escritas";
import { hastaLaEtiqueta, tramosDeEnlace } from "./tramos";

/** Una página con etiquetas: [entrada, arriba, izquierda]. Todas miden 0,05 de alto. */
const pagina = (paginaId: string, ...etiquetas: [string, number, number?][]): PaginaEscrita => ({
  paginaId, marca: "m", escrita: true, estado: "activa",
  ...(etiquetas.length && { enlaces: etiquetas.map(([enlaceId, arriba, izquierda = 0.1]) => ({ enlaceId, arriba, izquierda, ancho: 0.4, alto: 0.05 })) }),
});
const franjas = (tramos: ReturnType<typeof tramosDeEnlace>) =>
  tramos.map(t => [t.paginaId, Number(t.desde.toFixed(3)), Number(t.hasta.toFixed(3))]);

describe("la parte de la hoja de cada nota", () => {
  it("va de debajo de su etiqueta al comienzo de la siguiente, aunque sea de otro capítulo", () => {
    // Llegan en cualquier orden: manda la posición, no la lista.
    const hoja = [pagina("a", ["tres", 0.7], ["uno", 0.1], ["dos", 0.4])];
    expect(franjas(tramosDeEnlace(hoja, "uno"))).toEqual([["a", 0.15, 0.4]]);
    expect(franjas(tramosDeEnlace(hoja, "dos"))).toEqual([["a", 0.45, 0.7]]);
    expect(franjas(tramosDeEnlace(hoja, "tres"))).toEqual([["a", 0.75, 1]]);
  });

  it("la última sigue en las páginas que vienen, hasta la próxima etiqueta", () => {
    const hojas = [pagina("a", ["uno", 0.8]), pagina("b"), pagina("c", ["dos", 0.3]), pagina("d")];
    expect(franjas(tramosDeEnlace(hojas, "uno"))).toEqual([["a", 0.85, 1], ["b", 0, 1], ["c", 0, 0.3]]);
    expect(franjas(tramosDeEnlace(hojas, "dos"))).toEqual([["c", 0.35, 1], ["d", 0, 1]]);
    // Una etiqueta pegada al borde no deja una franja de un renglón vacío.
    expect(franjas(tramosDeEnlace([pagina("a", ["uno", 0.95]), pagina("b", ["dos", 0])], "uno"))).toEqual([]);
  });

  it("con copias empieza en la primera, y las demás también son límites", () => {
    const hojas = [pagina("a", ["uno", 0.1], ["uno", 0.5]), pagina("b", ["uno", 0.2])];
    expect(franjas(tramosDeEnlace(hojas, "uno"))).toEqual([["a", 0.15, 0.5]]);
  });

  it("mover la etiqueta de al lado mueve el límite", () => {
    const con = (dos: number) => franjas(tramosDeEnlace([pagina("a", ["uno", 0.1], ["dos", dos])], "uno"));
    expect([con(0.4), con(0.6)]).toEqual([[["a", 0.15, 0.4]], [["a", 0.15, 0.6]]]);
  });

  it("dos etiquetas a la misma altura comparten lo de abajo en vez de quedarse sin nada", () => {
    const hoja = [pagina("a", ["uno", 0.1, 0.05], ["dos", 0.11, 0.5], ["tres", 0.6])];
    expect(franjas(tramosDeEnlace(hoja, "uno"))).toEqual([["a", 0.15, 0.6]]);
    expect(franjas(tramosDeEnlace(hoja, "dos"))).toEqual([["a", 0.16, 0.6]]);
  });

  it("lo que hay antes de la primera etiqueta no es de ninguna entrada", () => {
    expect(franjas(hastaLaEtiqueta([pagina("a"), pagina("b", ["uno", 0.4]), pagina("c")]))).toEqual([["a", 0, 1], ["b", 0, 0.4]]);
    expect(hastaLaEtiqueta([pagina("a", ["uno", 0])])).toEqual([]);
  });

  it("un cuadrito no parte la nota donde está puesto, ni lo que va antes de la primera etiqueta", () => {
    const enCuadro = (p: PaginaEscrita, id: string): PaginaEscrita =>
      ({ ...p, enlaces: p.enlaces!.map(l => l.enlaceId === id ? { ...l, forma: "cuadro" as const } : l) });
    const hoja = pagina("a", ["uno", 0.1], ["dos", 0.4], ["tres", 0.7]);
    expect(franjas(tramosDeEnlace([enCuadro(hoja, "dos")], "uno"))).toEqual([["a", 0.15, 0.7]]);
    expect(franjas(hastaLaEtiqueta([enCuadro(hoja, "uno")]))).toEqual([["a", 0, 0.4]]);
    // Tampoco en las páginas donde sigue.
    expect(franjas(tramosDeEnlace([pagina("a", ["uno", 0.8]), enCuadro(pagina("b", ["dos", 0.3]), "dos"), pagina("c", ["tres", 0.2])], "uno")))
      .toEqual([["a", 0.85, 1], ["b", 0, 1], ["c", 0, 0.2]]);
    // Volver a mostrar la cita devuelve a cada una lo suyo.
    expect(franjas(tramosDeEnlace([hoja], "uno"))).toEqual([["a", 0.15, 0.4]]);
  });

  describe("de un cuadrito", () => {
    const enlace = (enlaceId: string, arriba: number, resto: Partial<EnlaceEscrito> = {}): EnlaceEscrito =>
      ({ enlaceId, izquierda: 0.1, arriba, ancho: 0.4, alto: 0.05, ...resto });
    const cuadrito = (arriba: number, izquierda = 0.6) => enlace("yo", arriba, { izquierda, ancho: 0.05, alto: 0.04, forma: "cuadro" });
    const con = (...enlaces: EnlaceEscrito[]): PaginaEscrita => ({ ...pagina("a"), enlaces });

    it("es la hoja a su alrededor, entre la cita de arriba y la de abajo", () => {
      const hoja = [con(enlace("uno", 0.1), cuadrito(0.3), enlace("dos", 0.7)), pagina("b")];
      expect(tramosDeEnlace(hoja, "yo")).toEqual([
        { paginaId: "a", marca: "m", desde: 0.1 + 0.05, hasta: 0.7, parcial: true, cuadro: { x: 0.6, y: 0.3, ancho: 0.05, alto: 0.04 } }]);
      // Sin otra cita llega al borde de su página, y nunca sigue en la siguiente.
      expect(franjas(tramosDeEnlace([con(cuadrito(0.3)), pagina("b")], "yo"))).toEqual([["a", 0, 1]]);
      // Otro cuadrito no lo limita.
      expect(franjas(tramosDeEnlace([con(cuadrito(0.3), enlace("otro", 0.5, { forma: "cuadro" }))], "yo"))).toEqual([["a", 0, 1]]);
    });

    it("encima de una cita, esa no lo parte", () => {
      expect(franjas(tramosDeEnlace([con(enlace("uno", 0.1), enlace("dos", 0.3), cuadrito(0.32, 0.2), enlace("tres", 0.6))], "yo")))
        .toEqual([["a", 0.15, 0.6]]);
    });

    it("si además tiene una copia con cita, manda la cita, esté antes o después", () => {
      const cita = enlace("yo", 0.5);
      expect(franjas(tramosDeEnlace([con(cuadrito(0.2), cita)], "yo"))).toEqual([["a", 0.55, 1]]);
      expect(franjas(tramosDeEnlace([con(cita, cuadrito(0.8))], "yo"))).toEqual([["a", 0.55, 1]]);
      expect(franjas(tramosDeEnlace([con(cuadrito(0.2)), { ...con(cita), paginaId: "b" }], "yo"))).toEqual([["b", 0.55, 1]]);
      // Si todas son cuadritos, el primero.
      expect(tramosDeEnlace([con(cuadrito(0.6), cuadrito(0.2))], "yo")[0].cuadro).toMatchObject({ y: 0.2 });
    });

    it("una forma que no se conoce es una cita", () => {
      const rara = { ...enlace("yo", 0.2), forma: "nube" as "cita" };
      expect(franjas(tramosDeEnlace([con(rara, enlace("dos", 0.6))], "yo"))).toEqual([["a", 0.25, 0.6]]);
      expect(franjas(hastaLaEtiqueta([con(rara)]))).toEqual([["a", 0, 0.2]]);
    });
  });

  it("una entrada sin etiqueta, o un índice de una versión anterior, no tiene parte", () => {
    expect(tramosDeEnlace([pagina("a", ["uno", 0.1])], "otra")).toEqual([]);
    expect(tramosDeEnlace([pagina("a")], "uno")).toEqual([]);
  });
});

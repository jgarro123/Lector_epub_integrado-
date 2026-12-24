import { describe, expect, it } from "vitest";
import type { PaginaEscrita } from "./escritas";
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

  it("una entrada sin etiqueta, o un índice de una versión anterior, no tiene parte", () => {
    expect(tramosDeEnlace([pagina("a", ["uno", 0.1])], "otra")).toEqual([]);
    expect(tramosDeEnlace([pagina("a")], "uno")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { Saltos, type Partida } from "./saltos";

const partida = (cfi: string, fraccion = 0.1): Partida => ({ cfi, fraccion });

describe("camino de vuelta de los saltos", () => {
  it("varias consultas seguidas vuelven a la primera página", () => {
    const saltos = new Saltos();
    expect(saltos.estado).toBeNull();
    saltos.saltar(partida("a"));
    saltos.saltar(partida("b"));
    expect(saltos.estado).toBe("flotante");
    expect(saltos.ultima?.cfi).toBe("a");
    expect(saltos.volver()).toBe(false); // no se leyó en el destino: el avance sigue intacto
    expect(saltos.estado).toBeNull();
  });

  it("pasar una página cuenta como leer allí, pero no borra el camino", () => {
    const saltos = new Saltos();
    saltos.saltar(partida("a"));
    saltos.leer();
    expect(saltos.estado).toBe("guardado");
    expect(saltos.volver()).toBe(true);
    expect(saltos.ultima).toBeUndefined();
  });

  it("un salto desde el lugar nuevo vuelve a ese lugar, y después al primero", () => {
    const saltos = new Saltos();
    saltos.saltar(partida("a", 0.1));
    saltos.leer();
    saltos.saltar(partida("b", 0.7));
    expect(saltos.ultima?.cfi).toBe("b");
    expect(saltos.primera?.fraccion).toBe(0.1); // el límite de la lupa no se mueve
    expect(saltos.volver()).toBe(false);
    expect(saltos.estado).toBe("guardado");
    expect(saltos.ultima?.cfi).toBe("a");
    expect(saltos.volver()).toBe(true);
  });

  it("quedarse olvida el camino completo", () => {
    const saltos = new Saltos();
    saltos.saltar(partida("a"));
    saltos.olvidar();
    expect(saltos.estado).toBeNull();
    saltos.saltar(partida("c"));
    expect(saltos.ultima?.cfi).toBe("c");
  });
});

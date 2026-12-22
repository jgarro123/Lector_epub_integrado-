import { describe, expect, it } from "vitest";
import { RuedaPagina } from "./rueda";

describe("rueda del ratón", () => {
  it("cada muesca pasa una página, hacia adelante o hacia atrás", () => {
    const rueda = new RuedaPagina();
    expect(rueda.mover(100, 0)).toBe(1);
    expect(rueda.mover(100, 400)).toBe(1);
    expect(rueda.mover(-100, 800)).toBe(-1);
  });

  it("la inercia de un panel táctil pasa una sola página", () => {
    const rueda = new RuedaPagina();
    let paginas = 0;
    for (let i = 0; i < 60; i++) paginas += rueda.mover(60 * 0.95 ** i, i * 16);
    expect(paginas).toBe(1);
  });

  it("un roce pequeño no pasa página y no se suma al siguiente gesto", () => {
    const rueda = new RuedaPagina();
    expect(rueda.mover(15, 0)).toBe(0);
    expect(rueda.mover(30, 1000)).toBe(0);
  });

  it("muescas muy seguidas no saltan varias páginas de golpe", () => {
    const rueda = new RuedaPagina();
    expect([0, 40, 80, 120].map(t => rueda.mover(100, t))).toEqual([1, 0, 0, 0]);
  });
});

// El tamaño del águila en cada pantalla. Que estén todas sus imágenes lo comprueba e2e/aguila.spec.ts.
import { describe, expect, it } from "vitest";
import { escala, leerFicha } from "./secuencia";

describe("el tamaño del águila", () => {
  const ficha = leerFicha({ ancho: 336, alto: 224, fotogramas: 78, porSegundo: 5, bucle: false, quieto: 27 });

  it("se amplía siempre un número entero de veces", () => {
    expect(escala(ficha, true, 336)).toBe(1); // PC
    expect(escala(ficha, true, 336 * 2)).toBe(2); // tablet
    expect(escala(ficha, true, 256 * 2.625)).toBe(2); // teléfono
    expect(escala(ficha, true, 100)).toBe(1); // nunca desaparece
  });

  it("rechaza una ficha dañada", () => expect(() => leerFicha({ ...ficha, fotogramas: 0 })).toThrow());
});

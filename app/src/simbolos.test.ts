import { describe, expect, it } from "vitest";
import { DESTINOS } from "./core/cuadernos";
import { nombreEscrito, simboloEscrito } from "./simbolos";

describe("los símbolos de lo escrito a mano", () => {
  it("se distinguen sin el color y dicen dónde vive cada nota", () => {
    const dibujos = DESTINOS.map(lugar => simboloEscrito(lugar).match(/<path[^>]+>/)![0]);
    expect(new Set(dibujos).size).toBe(3);
    expect(DESTINOS.map(nombreEscrito)).toEqual([
      "Nota suelta, escrita a mano", "Nota de capítulo, escrita a mano", "Nota del libro, escrita a mano"]);
    for (const lugar of DESTINOS) expect(simboloEscrito(lugar)).toContain(`aria-label="${nombreEscrito(lugar)}"`);
  });
});

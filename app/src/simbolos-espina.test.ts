import { describe, expect, it } from "vitest";
import { DESTINOS } from "./core/cuadernos";
import { nombreDeMano, simbolo } from "./simbolos-espina";

describe("los símbolos de lo escrito a mano", () => {
  it("son tres dibujos distintos, sin contar con el color", () => {
    const dibujos = DESTINOS.map(lugar => simbolo(lugar));
    expect(new Set(dibujos).size).toBe(3);
    for (const d of dibujos) expect(d).not.toMatch(/(fill|stroke)="(?!none)/);
  });

  it("la nota suelta es un lápiz de solo borde", () => {
    const caja = document.createElement("div");
    caja.innerHTML = simbolo("suelta");
    // «contorno» es lo que los estilos dejan sin relleno.
    expect([...caja.querySelectorAll("path")].map(p => p.getAttribute("class"))).toEqual(["contorno lapiz"]);
  });

  it("dicen dónde vive la nota y, con una cita larga, solo su comienzo", () => {
    expect(DESTINOS.map(lugar => nombreDeMano(lugar))).toEqual([
      "Nota suelta, escrita a mano", "Nota del capítulo, escrita a mano", "Nota del libro, escrita a mano"]);
    expect(nombreDeMano("libro", "adarga antigua")).toBe("Nota del libro, escrita a mano: «adarga antigua»");
    expect(nombreDeMano("suelta", "a".repeat(200))).toHaveLength("Nota suelta, escrita a mano: «»".length + 60);
    // Con botón propio el nombre va en él; el dibujo no lo repite.
    expect(simbolo("libro")).toContain('aria-hidden="true"');
    expect(simbolo("libro", nombreDeMano("libro"))).toContain('aria-label="Nota del libro, escrita a mano"');
  });
});

import { describe, expect, it } from "vitest";
import { construirMapa } from "./core/mapa";
import { crearSubrayado, type Nota } from "./core/notas";
import { dibujarPez, prepararPez } from "./pez";

const capitulos = [{ etiqueta: "Uno", fraccion: 0, href: "" }, { etiqueta: "Dos", fraccion: 0.5, href: "" }];
/** El dibujo de un libro con un pasaje escrito a mano en cada lugar que se pida. */
function dibujo(lugares: number[], zoom = 1, tel = false) {
  const notas = lugares.map((fraccion, i): Nota => crearSubrayado({
    libroId: "l", dispositivoId: "pc", id: "n" + i, color: "#f2ca52",
    ancla: { cfi: "x", fraccion, cita: "cita " + i, prefijo: "", sufijo: "" },
  }));
  const mapa = construirMapa(notas, capitulos, "l", () => true);
  const caja = document.createElement("div");
  caja.innerHTML = dibujarPez(prepararPez(mapa, new Map(notas.map(n => [n.id, n])), 0.2), tel ? 844 : 1200, tel ? 340 : 700, tel, zoom);
  const simbolos = [...caja.querySelectorAll<HTMLElement>(".simbolo")].map(el => ({
    id: el.dataset.saltar!, abajo: el.classList.contains("abajo"), x: parseFloat(el.style.left), ancho: parseFloat(el.style.width),
  }));
  return { simbolos, gotas: caja.querySelectorAll(".gota").length };
}

describe("los símbolos en la espina", () => {
  for (const tel of [false, true]) it(`muy juntos ninguno tapa a otro ni desaparece: ${tel ? "teléfono" : "tablet"}`, () => {
    const juntas = Array.from({ length: 30 }, (_, i) => 0.3 + i * 0.002);
    const { simbolos, gotas } = dibujo(juntas, 1, tel);
    expect(simbolos.length).toBeGreaterThan(1);
    expect(gotas).toBeGreaterThan(0);
    expect(simbolos.length + gotas).toBe(juntas.length);
    for (const a of simbolos) for (const b of simbolos) {
      if (a.id !== b.id && a.abajo === b.abajo) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(a.ancho - 0.01);
    }
  });

  it("al acercar se abren más, y ninguno cruza de lado", () => {
    const juntas = Array.from({ length: 12 }, (_, i) => 0.3 + i * 0.008);
    const lejos = dibujo(juntas), cerca = dibujo(juntas, 10);
    expect(cerca.simbolos.length).toBeGreaterThan(lejos.simbolos.length);
    expect(cerca.gotas).toBe(0);
    const lados = new Map(cerca.simbolos.map(s => [s.id, s.abajo]));
    for (const s of lejos.simbolos) expect(lados.get(s.id)).toBe(s.abajo);
  });
});

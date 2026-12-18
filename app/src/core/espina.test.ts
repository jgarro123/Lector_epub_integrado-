import { describe, expect, it } from "vitest";
import { acomodarFichas, comienzoYFinal, PERFIL, repartirPistas, romano } from "./espina";

it("corta en palabras completas y conserva ambos extremos sin partir una palabra larga", () => {
  expect(comienzoYFinal("hola mundo", 12)).toEqual(["hola mundo"]);
  expect(comienzoYFinal("El cielo es azul y la tierra blanca", 20)).toEqual(["El cielo es", "blanca"]);
  const larga = "árbol".repeat(50);
  expect(comienzoYFinal(larga + " en el monte", 130)).toEqual([larga, "en el monte"]);
  expect(comienzoYFinal(larga, 130)).toEqual([larga]);
});

it("numera capítulos en romano", () => {
  expect([1, 4, 9, 40, 99, 451, 1994].map(romano)).toEqual(["I", "IV", "IX", "XL", "XCIX", "CDLI", "MCMXCIV"]);
});

it("alterna las pistas solapadas y reutiliza la primera con dos píxeles libres", () => {
  const { pistas, alto } = repartirPistas([
    { id: "d", a: 42, b: 88 }, { id: "a", a: 20, b: 40 },
    { id: "b", a: 32, b: 70 }, { id: "c", a: 41, b: 52 },
  ], 5);
  expect([...pistas.values()]).toEqual([-6, 6, -11, -6]);
  expect(alto).toBe(20);
});

describe("perfil de las dos caras de la espina", () => {
  it.each([true, false])("mantiene cerca y separadas 40 fichas largas, teléfono %s", tel => {
    const { ancho, separacion } = tel ? PERFIL.telefono : PERFIL.grande;
    const medidas = Array.from({ length: 40 }, (_, i) => ({
      id: String(i), inicio: i / 160, fin: 0.25 + i / 160, alto: 130 + (i * 7) % 96,
    })).reverse();
    const lienzo = acomodarFichas(medidas, 844, 356, tel, 580);
    expect(lienzo.util).toBeCloseTo(10 * (ancho + separacion) * 1.15);
    expect(lienzo.alto - lienzo.eje).toBeGreaterThan(580);
    for (const [i, f] of lienzo.fichas.entries()) {
      expect(f.id).toBe(String(i));
      expect(f.x).toBeGreaterThanOrEqual(lienzo.inicio - 10);
      expect(f.x + ancho).toBeLessThanOrEqual(lienzo.ancho);
      expect(f.top).toBeGreaterThanOrEqual(0);
      expect(f.top + f.alto).toBeLessThanOrEqual(lienzo.alto);
      expect(Math.abs(f.x + ancho / 2 - f.centro)).toBeLessThanOrEqual(3 * ancho + 0.01);
      for (const g of lienzo.fichas.slice(i + 1)) {
        expect(f.x + ancho <= g.x || g.x + ancho <= f.x ||
          f.top + f.alto <= g.top || g.top + g.alto <= f.top).toBe(true);
      }
    }
  });

  it("elige la cara de menor coste antes de alejarse del pasaje", () => {
    const { fichas } = acomodarFichas([85, 21, 100].map((alto, i) => ({
      id: String(i), inicio: 0.5, alto,
    })), 1200, 700, false);
    expect(fichas.map(f => f.arriba)).toEqual([true, false, false]);
    expect(fichas[2].x).toBe(fichas[0].x);
    expect(fichas[2].y).toBe(fichas[1].y + 21 + 10);
  });

  it("un capítulo sin marcas ocupa al menos la pantalla", () => {
    expect(acomodarFichas([], 1000, 500, false)).toMatchObject({ ancho: 1000, alto: 500, eje: 250, fichas: [] });
  });
});

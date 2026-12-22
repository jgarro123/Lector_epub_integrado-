import { describe, expect, it } from "vitest";
import { acomodarFichas, amarre, comienzoYFinal, Hilera, PERFIL, repartirBarras, repartirPistas, romano } from "./espina";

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

describe("las fichas se abren a los dos lados", () => {
  it("las que chocan se reparten alrededor de su pasaje y una suelta queda centrada", () => {
    const h = new Hilera(100, 10, 0, 2000);
    for (const ideal of [500, 500, 500, 1200]) h.poner(ideal);
    expect(h.posiciones()).toEqual([390, 500, 610, 1200]);
  });

  it("probar anuncia el sitio sin moverlas, respeta los bordes y no admite más de las que caben", () => {
    const h = new Hilera(100, 10, 0, 330);
    h.poner(-40);
    expect(h.probar(-40).x).toBe(110);
    expect(h.posiciones()).toEqual([0]);
    h.poner(300);
    expect(h.posiciones()).toEqual([0, 230]);
    h.poner(300);
    expect(h.posiciones()).toEqual([0, 120, 230]);
    expect(h.probar(300).desvio).toBe(Infinity);
  });

  it.each([true, false])("con 40 notas repartidas no hay un lado preferido ni líneas acostadas, teléfono %s", tel => {
    const { ancho } = tel ? PERFIL.telefono : PERFIL.grande;
    const medidas = Array.from({ length: 40 }, (_, i) => ({ id: String(i), inicio: i / 40, alto: 70 + (i * 37) % 60 }));
    const { fichas } = acomodarFichas(medidas, tel ? 844 : 1133, tel ? 356 : 700, tel);
    const desvios = fichas.map(f => f.x + ancho / 2 - f.centro);
    const izquierda = desvios.filter(d => d < -5).length, derecha = desvios.filter(d => d > 5).length;
    expect(Math.abs(izquierda - derecha)).toBeLessThanOrEqual(8);
    const arriba = fichas.filter(f => f.arriba).length;
    expect(Math.abs(arriba - 20)).toBeLessThanOrEqual(5);
    for (const f of fichas) {
      const dx = amarre(f.centro, f.x, ancho, PERFIL.amarre) - f.centro;
      const dy = (f.arriba ? f.top + f.alto : f.top) - f.origen;
      expect(Math.abs(dx)).toBeLessThanOrEqual(1.5 * Math.abs(dy));
    }
  });

  it("cada nota tiene su barra: las de un mismo lugar quedan juntas y ninguna encima de otra", () => {
    const lados = Array.from({ length: 10 }, (_, i) => (i % 2 ? -1 : 1));
    const { barras, paso } = repartirBarras(Array(10).fill(50), lados, 4, 0, 200);
    expect(paso).toBe(4);
    for (const lado of [1, -1]) {
      expect(barras.filter(b => b.lado === lado).map(b => b.x)).toEqual([42, 46, 50, 54, 58]);
    }
    expect(repartirBarras([90], [1], 4, 0, 200).barras).toEqual([{ x: 90, lado: 1 }]);
  });

  it("si no caben a su ancho se afinan, y siguen siendo una por nota", () => {
    const { barras, paso } = repartirBarras(Array(300).fill(50), Array.from({ length: 300 }, (_, i) => (i % 2 ? -1 : 1)), 4, 0, 300);
    expect(paso).toBe(2);
    expect(new Set(barras.map(b => b.lado + ":" + b.x.toFixed(2))).size).toBe(300);
    expect(Math.min(...barras.map(b => b.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...barras.map(b => b.x))).toBeLessThanOrEqual(300);
  });

  it("al acercar poco a poco, las barras se deslizan sin saltos ni cruces", () => {
    const lugares = [0.1, 0.1, 0.11, 0.12, 0.12, 0.3, 0.31, 0.31, 0.32, 0.6, 0.9, 0.9, 0.9, 0.91];
    const lados = lugares.map((_, i) => (i % 2 ? -1 : 1));
    const con = (zoom: number) => repartirBarras(lugares.map(f => f * 600 * zoom), lados, 5, 0, 600 * zoom).barras;
    let antes = con(1);
    for (let zoom = 1.01; zoom < 4; zoom += 0.01) {
      const ahora = con(zoom);
      ahora.forEach((b, i) => {
        expect(b.lado).toBe(antes[i].lado);
        expect(Math.abs(b.x - antes[i].x)).toBeLessThan(8); // la espina misma crece 6 px por paso
        const siguiente = ahora.slice(i + 1).find(o => o.lado === b.lado);
        if (siguiente) expect(siguiente.x - b.x).toBeGreaterThan(4.99);
      });
      antes = ahora;
    }
  });
});

describe("perfil de las dos caras de la espina", () => {
  it.each([true, false])("mantiene cerca y separadas 40 fichas largas, teléfono %s", tel => {
    const { ancho, separacion, inicio } = tel ? PERFIL.telefono : PERFIL.grande;
    const medidas = Array.from({ length: 40 }, (_, i) => ({
      id: String(i), inicio: i / 160, fin: 0.25 + i / 160, alto: 130 + (i * 7) % 96,
    })).reverse();
    const lienzo = acomodarFichas(medidas, 844, 356, tel, 580);
    expect(lienzo.util).toBeCloseTo(10 * (ancho + separacion) * 1.15);
    expect(lienzo.alto - lienzo.eje).toBeGreaterThan(580);
    for (const [i, f] of lienzo.fichas.entries()) {
      expect(f.id).toBe(String(i));
      expect(f.x).toBeGreaterThanOrEqual(inicio - 10);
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

// Dónde va cada cosa en la espina de la historia, en la tablet, el PC y el teléfono.
import { describe, expect, it } from "vitest";
import { acomodar, ALTO_PORTADA, DEDO, marcoDeMiniatura, medidas, nivelDe, situarCubiertas } from "./acomodo-historia";
import { construirHistoria, type Historia, type LibroLeido } from "./historia";
import type { DiaDeLectura } from "./modelo";
import type { Nota } from "./notas";

const AHORA = new Date(2026, 11, 24, 20);
const diaDe = (haceDias: number) => {
  const d = new Date(2026, 11, 24 - haceDias, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const libro = (libroId: string): LibroLeido => ({ libroId, titulo: libroId, autor: "", quitado: false });

/** Cada tramo: libro, hace cuántos días se empezó y durante cuántos se leyó. */
function historia(tramos: [string, number, number][], notasPorDia = 0): Historia {
  const lecturas: DiaDeLectura[] = [], notas: Nota[] = [];
  for (const [libroId, hace, dura] of tramos) for (let i = 0; i < dura; i++) {
    lecturas.push({ libroId, dia: diaDe(hace - i), dispositivoId: "t", desdeFraccion: 0.3, hastaFraccion: 0.4, minutos: 1, actualizadoEn: "" });
    for (let k = 0; k < notasPorDia; k++) {
      notas.push({ id: `${libroId}${i}-${k}`, libroId, creadoEn: new Date(2026, 11, 24 - hace + i, 19, k * 4).toISOString() } as Nota);
    }
  }
  return construirHistoria({ libros: [...new Set(tramos.map(t => t[0]))].map(libro), lecturas, notas, ahora: AHORA });
}
const pocas = historia([["uno", 13, 10], ["dos", 10, 11], ["tres", 2, 3]], 2);
const anos = historia(Array.from({ length: 70 }, (_, i) => ["l" + i, 1700 - i * 24, 8 + (i * 7) % 30] as [string, number, number]), 1);
const PANTALLAS = [["PC o tablet", 1280, 758, false], ["teléfono", 844, 356, true]] as const;

describe.each(PANTALLAS)("en %s", (_nombre, W, H, tel) => {
  const tipo = tel ? "tel" : "grande";
  const pasos = (h: Historia) => {
    const { lejos, cerca } = medidas(h, W, tel);
    return [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map(k => lejos * (cerca / lejos) ** k);
  };

  it.each([["pocas semanas", pocas], ["cinco años", anos]])("con %s, las portadas no se pisan ni se salen por arriba", (_caso, h) => {
    for (const px of pasos(h)) {
      const pl = acomodar(h, px, W, H, tel);
      const { celda, altoCelda, h: alto } = pl.cubiertas;
      expect(Math.min(celda, altoCelda)).toBeGreaterThanOrEqual(DEDO);
      expect(alto).toBeLessThanOrEqual(ALTO_PORTADA[tipo][1]);
      for (const parte of [0, 0.3, 0.6, 1]) {
        const cajas = situarCubiertas(pl, (pl.ancho - W) * parte);
        cajas.forEach((a, i) => {
          expect(a.top).toBeGreaterThanOrEqual(8);
          expect(a.top + altoCelda).toBeLessThan(pl.yPista(a.cubierta.temporadas[0]));
          for (const b of cajas.slice(i + 1)) {
            const pisa = a.x < b.x + celda - 0.01 && b.x < a.x + celda - 0.01 && a.top < b.top + altoCelda && b.top < a.top + altoCelda;
            expect(pisa).toBe(false);
          }
        });
      }
    }
  });

  it("de lejos son pequeñas aunque haya sitio, y ninguna temporada se pierde", () => {
    const lejos = acomodar(anos, medidas(anos, W, tel).lejos, W, H, tel);
    expect(lejos.cubiertas.h).toBeLessThanOrEqual(ALTO_PORTADA[tipo][0] + 1);
    for (const px of pasos(anos)) {
      const { todas } = acomodar(anos, px, W, H, tel).cubiertas;
      expect(todas.flatMap(c => c.temporadas.map(t => t.id)).sort()).toEqual(anos.temporadas.map(t => t.id).sort());
    }
    // Al acercar, los mazos se abren.
    const cerca = acomodar(anos, medidas(anos, W, tel).cerca, W, H, tel);
    expect(cerca.cubiertas.todas.every(c => c.temporadas.length === 1)).toBe(true);
  });

  it("con pocas semanas se ven los días y el dibujo queda en el medio", () => {
    const { lejos } = medidas(pocas, W, tel);
    const pl = acomodar(pocas, lejos, W, H, tel);
    expect(pl.nivel).toBe("dia");
    expect(pl.xHoy).toBeLessThanOrEqual(W);
    expect(pl.cubiertas.conTitulo).toBe(true);
    const arriba = Math.min(...situarCubiertas(pl, 0).map(c => c.top)), abajo = H - pl.yRotulo - 16;
    expect(Math.abs(arriba - abajo)).toBeLessThan(H * 0.1);
  });

  it("la portada de un libro largo sigue a la vista mientras se recorre", () => {
    const h = historia([["largo", 120, 120]]);
    const pl = acomodar(h, medidas(h, W, tel).cerca, W, H, tel);
    for (let izq = 400; izq < pl.ancho - W - 400; izq += 300) {
      const [c] = situarCubiertas(pl, izq);
      expect(c.medio).toBeGreaterThan(izq);
      expect(c.medio).toBeLessThan(izq + W);
    }
  });

  it("cinco mil notas en un día no crecen hacia arriba ni se salen de su sitio", () => {
    const h = historia([["uno", 3, 1]]);
    const [temporada] = h.temporadas;
    const puntos = Array.from({ length: 5000 }, (_, i) => ({ nota: { id: String(i) } as Nota, t: temporada.desde + 0.7 + i / 1e6, temporada }));
    const pl = acomodar({ ...h, puntos }, medidas(h, W, tel).cerca, W, H, tel);
    const xs = pl.barras.map(b => b.x);
    expect(xs.length).toBeGreaterThan(5);
    expect(xs.length).toBeLessThan(80);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });
});

it("los niveles van de los años a los días", () => {
  expect([0.5, 3, 40].map(nivelDe)).toEqual(["ano", "mes", "dia"]);
});

it("el marco de la miniatura nunca se sale ni desaparece", () => {
  for (const [a, b] of [[anos.desde, anos.hoy], [anos.hoy - 1, anos.hoy], [anos.desde, anos.desde + 1]] as const) {
    const { x, ancho } = marcoDeMiniatura(anos, 160, [a, b]);
    expect(x).toBeGreaterThanOrEqual(0.5);
    expect(ancho).toBeGreaterThanOrEqual(4);
    expect(x + ancho).toBeLessThanOrEqual(160);
  }
});

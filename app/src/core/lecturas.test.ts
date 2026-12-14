// Pruebas de los días de lectura y del color de los libros.
import { describe, expect, it } from "vitest";
import { acumularLectura, diaLocal } from "./lecturas";
import { colorDesdeId, colorDominante } from "./color";

const evento = (fraccion: number, momento: string) => ({
  libroId: "L",
  fraccion,
  momento: new Date(momento),
  dispositivoId: "tablet",
});

describe("acumularLectura", () => {
  it("el primer paso de página del día abre el registro de ese día", () => {
    const dia = acumularLectura(undefined, evento(0.2, "2026-12-14T20:00:00"));
    expect(dia).toMatchObject({ dia: "2026-12-14", desdeFraccion: 0.2, hastaFraccion: 0.2, minutos: 0 });
  });

  it("los pasos siguientes amplían el tramo leído y suman minutos", () => {
    let dia = acumularLectura(undefined, evento(0.2, "2026-12-14T20:00:00"));
    dia = acumularLectura(dia, evento(0.25, "2026-12-14T20:02:00"));
    dia = acumularLectura(dia, evento(0.18, "2026-12-14T20:03:30")); // volvió atrás un poco
    expect(dia.desdeFraccion).toBe(0.18);
    expect(dia.hastaFraccion).toBe(0.25);
    expect(dia.minutos).toBe(3.5);
  });

  it("una pausa larga no cuenta como lectura", () => {
    let dia = acumularLectura(undefined, evento(0.2, "2026-12-14T08:00:00"));
    dia = acumularLectura(dia, evento(0.21, "2026-12-14T21:00:00"));
    expect(dia.minutos).toBe(0);
    expect(dia.hastaFraccion).toBe(0.21);
  });

  it("el día es el del calendario local del dispositivo", () => {
    expect(diaLocal(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("color de los libros", () => {
  it("toma el color dominante e ignora blancos y negros", () => {
    const pixeles: number[] = [];
    for (let i = 0; i < 60; i++) pixeles.push(200, 30, 30, 255); // rojo: la mayoría útil
    for (let i = 0; i < 100; i++) pixeles.push(255, 255, 255, 255); // fondo blanco: se ignora
    for (let i = 0; i < 10; i++) pixeles.push(20, 90, 200, 255); // algo de azul
    expect(colorDominante(new Uint8ClampedArray(pixeles))).toBe("#c81e1e");
  });

  it("sin colores útiles no inventa nada", () => {
    expect(colorDominante(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]))).toBeUndefined();
  });

  it("sin portada, el mismo libro tiene siempre el mismo color", () => {
    const id = "a3f9c21e" + "0".repeat(56);
    expect(colorDesdeId(id)).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorDesdeId(id)).toBe(colorDesdeId(id));
    expect(colorDesdeId("ffff" + id.slice(4))).not.toBe(colorDesdeId(id));
  });
});

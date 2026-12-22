import { describe, expect, it } from "vitest";
import { avanceDeOtro, nombresDeEquipos } from "./avance-de-otro";
import type { Copia } from "./core/archivos-sync";

const progreso = (dispositivoId: string, porcentaje: number, leidoEn = "2026-01-02T10:00:00Z", capitulo?: string): Copia => ({
  ruta: "progreso/" + dispositivoId + ".json",
  archivo: { tipo: "progreso", schemaVersion: 1, dispositivoId, escritoEn: leidoEn,
    registros: [{ libroId: "l", cfi: "cfi-" + porcentaje, porcentaje, capitulo, leidoEn, dispositivoId }] },
});
const equipo = (dispositivoId: string, nombre: string): Copia => ({
  ruta: "dispositivos/" + dispositivoId + ".json",
  archivo: { tipo: "dispositivos", schemaVersion: 1, dispositivoId, escritoEn: "2026-01-02T10:00:00Z",
    registros: [{ dispositivoId, nombre, plataforma: "x", ultimaVez: "2026-01-02T10:00:00Z" }] },
});

it("los equipos se llaman como en una frase, y el teléfono no es «la tablet»", () => {
  const nombres = nombresDeEquipos([equipo("t", "Tablet Android"), equipo("m", "Teléfono Android"), equipo("x", "Portátil")]);
  expect([...nombres.values()]).toEqual(["la tablet", "el teléfono", "«Portátil»"]);
});

describe("aviso de avance en otro dispositivo", () => {
  it("nombra el dispositivo y el capítulo", () => {
    const aviso = avanceDeOtro([progreso("t", 60, undefined, "Capítulo 9"), equipo("t", "Tablet Android")], "l", "pc", 0.2);
    expect(aviso?.texto).toBe("En la tablet ibas en «Capítulo 9»");
    expect(aviso?.progreso.cfi).toBe("cfi-60");
  });

  it("calla si aquí se va igual o más adelante, o si el avance es propio o de otro libro", () => {
    expect(avanceDeOtro([progreso("t", 60)], "l", "pc", 0.6)).toBeNull();
    expect(avanceDeOtro([progreso("pc", 60)], "l", "pc", 0.1)).toBeNull();
    expect(avanceDeOtro([progreso("t", 60)], "otro", "pc", 0.1)).toBeNull();
    expect(avanceDeOtro([], "l", "pc", 0)).toBeNull();
  });

  it("vale lo último que se leyó, aunque otro dispositivo olvidado fuera más lejos", () => {
    const copias = [progreso("viejo", 95, "2025-01-01T00:00:00Z"), progreso("t", 40)];
    expect(avanceDeOtro(copias, "l", "pc", 0.1)?.progreso.porcentaje).toBe(40);
    expect(avanceDeOtro(copias, "l", "pc", 0.5)).toBeNull();
  });

  it("un avance nuevo tiene otra clave: descartar uno no silencia el siguiente", () => {
    const a = avanceDeOtro([progreso("t", 40)], "l", "pc", 0)!;
    const b = avanceDeOtro([progreso("t", 50, "2026-01-03T10:00:00Z")], "l", "pc", 0)!;
    expect(a.clave).not.toBe(b.clave);
    expect(a.texto).toBe("En otro dispositivo ibas más adelante");
  });
});

// @vitest-environment node
// Pruebas del servicio de notas contra la base de datos simulada.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { cambiarNota, notasDe, paletaDe, quitarNota, subrayar } from "./notas";
import { cargarNota } from "./almacen";
import { PALETA_INICIAL } from "./core/paleta";
import type { Ancla } from "./core/notas";

const ancla = (fraccion: number): Ancla => ({ cfi: `cfi-${fraccion}`, fraccion, cita: "texto", prefijo: "", sufijo: "" });

beforeEach(
  () =>
    new Promise<void>((resolver) => {
      const peticion = indexedDB.deleteDatabase("mi-lector");
      peticion.onsuccess = () => resolver();
    }),
);

describe("servicio de notas", () => {
  it("subrayar guarda la nota y las de un libro salen por orden de aparición", async () => {
    await subrayar("L", ancla(0.6), PALETA_INICIAL[0], "fondo", "tablet");
    await subrayar("L", ancla(0.2), PALETA_INICIAL[1], "linea", "tablet");
    await subrayar("OTRO", ancla(0.1), PALETA_INICIAL[0], "fondo", "tablet");

    const notas = await notasDe("L");
    expect(notas.map((n) => n.ancla?.fraccion)).toEqual([0.2, 0.6]);
    expect(notas[0].estilo).toBe("linea");
  });

  it("escribir la nota de un subrayado sube su versión sin tocar creadoEn", async () => {
    const nota = await subrayar("L", ancla(0.3), PALETA_INICIAL[0], "fondo", "pc", new Date("2026-12-14T10:00:00Z"));
    await cambiarNota(nota.id, { contenido: "Esto me gustó" }, new Date("2026-12-15T10:00:00Z"));

    const guardada = await cargarNota(nota.id);
    expect(guardada).toMatchObject({ contenido: "Esto me gustó", version: 2, creadoEn: "2026-12-14T10:00:00.000Z" });
  });

  it("un color nuevo entra en la paleta del libro; uno conocido no la cambia", async () => {
    expect(await paletaDe("L")).toEqual(PALETA_INICIAL);
    await subrayar("L", ancla(0.1), PALETA_INICIAL[2], "fondo", "pc");
    expect(await paletaDe("L")).toEqual(PALETA_INICIAL);
    await subrayar("L", ancla(0.2), "#123456", "fondo", "pc");
    expect((await paletaDe("L"))[0]).toBe("#123456");
    expect(await paletaDe("OTRO")).toEqual(PALETA_INICIAL); // cada libro tiene la suya
  });

  it("quitar es un borrado lógico: la nota sigue guardada pero ya no aparece", async () => {
    const nota = await subrayar("L", ancla(0.4), PALETA_INICIAL[0], "fondo", "pc");
    await quitarNota(nota.id);
    expect(await notasDe("L")).toHaveLength(0);
    expect((await cargarNota(nota.id))?.borrado).toBe(true);
    await expect(cambiarNota(nota.id, { contenido: "x" })).rejects.toThrow(/ya no existe/);
  });
});

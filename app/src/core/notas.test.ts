// Pruebas del núcleo de notas y de la paleta del libro.
import { describe, expect, it } from "vitest";
import {
  borrarNota, crearEntradaCuaderno, crearMarcador, crearNotaCapitulo, crearNotaMargen, crearSubrayado,
  cuadernoDelLibro, editarNota, esLarga, notasDelLibro, restaurarNota, type Ancla,
} from "./notas";
import { SCHEMA_VERSION } from "./modelo";
import { PALETA_INICIAL, usarColor } from "./paleta";

const ancla = (fraccion: number): Ancla => ({
  cfi: `epubcfi(/6/4!/4/2,/1:0,/1:${Math.round(fraccion * 100)})`,
  fraccion,
  cita: "En un lugar de la Mancha",
  prefijo: "",
  sufijo: ", de cuyo nombre",
});
const subrayado = (fraccion = 0.1, ahora = new Date("2026-12-14T10:00:00Z")) =>
  crearSubrayado({ libroId: "L", dispositivoId: "tablet", ancla: ancla(fraccion), color: "#f2c94c", ahora });

describe("crearSubrayado", () => {
  it("nace con versión 1, sin nota, con estilo fondo y fechas iguales", () => {
    const nota = subrayado();
    expect(nota).toMatchObject({ tipo: "subrayado", autor: "yo", contenido: "", estilo: "fondo", version: 1, borrado: false });
    expect(nota.creadoEn).toBe(nota.actualizadoEn);
    expect(nota.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("restaurarNota", () => {
  it.each(["yo", "claude"] as const)("deshace el borrado de una nota de %s sin cambiar nada más", (autor) => {
    const original = { ...subrayado(), autor, contenido: "Una idea", etiquetas: ["mar"], enlaces: ["otra"] };
    const borrada = borrarNota(original, new Date("2026-12-15T10:00:00Z"));
    const vuelta = restaurarNota(borrada, new Date("2026-12-15T10:00:05Z"));
    expect(vuelta).toEqual({ ...original, version: 3, actualizadoEn: "2026-12-15T10:00:05.000Z" });
    expect(borrada.borrado).toBe(true);
  });
});

describe("escalas de nota", () => {
  const datos = { libroId: "L", dispositivoId: "tablet", ahora: new Date("2026-12-14T10:00:00Z") };
  const punto = ancla(0.25);
  const margen = crearNotaMargen({ ...datos, ancla: punto });
  const capitulo = crearNotaCapitulo({ ...datos, ancla: punto, capitulo: "La partida" });
  const entrada = crearEntradaCuaderno(datos);
  const marcador = crearMarcador({ ...datos, ancla: punto, capitulo: "La partida" });

  it.each([margen, capitulo, entrada, marcador])("$tipo nace vacía, sin color ni estilo, con versión y fechas iniciales", (n) => {
    expect(n).toMatchObject({
      contenido: "", autor: "yo", version: 1, borrado: false, schemaVersion: SCHEMA_VERSION,
      creadoEn: datos.ahora.toISOString(), actualizadoEn: datos.ahora.toISOString(),
    });
    expect(n.color).toBeUndefined();
    expect(n.estilo).toBeUndefined();
  });

  it("el margen, el capítulo y el marcador llevan ancla, el cuaderno queda libre", () => {
    expect(marcador).toMatchObject({ tipo: "marcador", ancla: punto, capitulo: "La partida" });
    expect(margen).toMatchObject({ tipo: "nota_margen", ancla: punto });
    expect(capitulo).toMatchObject({ tipo: "nota_capitulo", ancla: punto, capitulo: "La partida" });
    expect(entrada.tipo).toBe("nota_libro");
    expect(entrada.ancla).toBeUndefined();
  });

  it("separa el cuaderno y lo ordena por creación, sin borradas ni otros libros", () => {
    const reciente = crearEntradaCuaderno({ ...datos, ahora: new Date("2026-12-15T10:00:00Z") });
    const anterior = editarNota(entrada, { contenido: "Actualizada" }, new Date("2026-12-16T10:00:00Z"));
    const notas = [anterior, margen, borrarNota(crearEntradaCuaderno(datos)), { ...entrada, libroId: "B" }, reciente];
    expect(notasDelLibro(notas, "L")).toEqual([margen]);
    expect(cuadernoDelLibro(notas, "L")).toEqual([reciente, anterior]);
  });
});

describe("editarNota", () => {
  it("sube la versión y la fecha, pero creadoEn no cambia nunca", () => {
    const nota = subrayado();
    const editada = editarNota(nota, { contenido: "Qué comienzo" }, new Date("2026-12-20T08:00:00Z"));
    expect(editada.version).toBe(2);
    expect(editada.contenido).toBe("Qué comienzo");
    expect(editada.creadoEn).toBe(nota.creadoEn);
    expect(editada.actualizadoEn).toBe("2026-12-20T08:00:00.000Z");
  });

  it("si editas una nota de Claude, pasa a ser tuya y conserva su fecha de creación", () => {
    const deClaude = { ...subrayado(), autor: "claude" as const };
    const mia = editarNota(deClaude, { contenido: "Me la quedo" });
    expect(mia.autor).toBe("yo");
    expect(mia.creadoEn).toBe(deClaude.creadoEn);
  });
});

describe("borrarNota", () => {
  it("es un borrado lógico con versión nueva", () => {
    const borrada = borrarNota(subrayado());
    expect(borrada.borrado).toBe(true);
    expect(borrada.version).toBe(2);
  });
});

describe("esLarga", () => {
  it("corta = globo; larga o con varios párrafos = ficha", () => {
    expect(esLarga("Bonita palabra")).toBe(false);
    expect(esLarga("x".repeat(281))).toBe(true);
    expect(esLarga("Primer párrafo.\n\nSegundo párrafo.")).toBe(true);
  });
});

describe("notasDelLibro", () => {
  it("deja fuera las borradas y las de otros libros, y ordena por posición", () => {
    const a = subrayado(0.5);
    const b = subrayado(0.2);
    const borrada = borrarNota(subrayado(0.3));
    const otra = { ...subrayado(0.1), libroId: "OTRO" };
    expect(notasDelLibro([a, b, borrada, otra], "L").map((n) => n.ancla?.fraccion)).toEqual([0.2, 0.5]);
  });
});

describe("usarColor", () => {
  it("un color que ya está no cambia el orden (no se mueve bajo el dedo)", () => {
    expect(usarColor(PALETA_INICIAL, PALETA_INICIAL[3])).toEqual(PALETA_INICIAL);
  });

  it("un color nuevo entra al principio y sale el último", () => {
    const nueva = usarColor(PALETA_INICIAL, "#123ABC");
    expect(nueva).toHaveLength(5);
    expect(nueva[0]).toBe("#123abc");
    expect(nueva).not.toContain(PALETA_INICIAL[4]);
  });
});

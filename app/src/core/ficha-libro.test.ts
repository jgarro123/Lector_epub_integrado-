// Las frases de la ficha: la historia se cuenta en palabras, sin cifras.
import { describe, expect, it } from "vitest";
import type { Experiencia } from "./biblioteca";
import { contarHistoria, estimarPaginas, nombreIdioma, textoPaginas, textoTamano } from "./ficha-libro";

const ahora = new Date("2026-06-10T12:00:00");
const vacia: Experiencia = { estado: "sin-empezar", dias: 0, minutos: 0, dispositivos: [], subrayados: 0, notas: 0, marcadores: 0 };
const leyendo: Experiencia = {
  ...vacia, estado: "leyendo", porcentaje: 50, capitulo: "La casa", empezadoEl: "2026-05-20", ultimoDia: "2026-06-09",
  dias: 12, minutos: 340, subrayados: 41, notas: 7,
};
const textos = (e: Experiencia, equipos?: string[]) => contarHistoria(e, ahora, equipos).map(f => f.texto);

describe("La historia de un libro", () => {
  it("cuenta por dónde vas y cuándo empezaste", () => {
    expect(contarHistoria(leyendo, ahora, ["la tablet", "el PC"])).toEqual([
      { dato: "lugar", texto: "Vas en «La casa», hacia la mitad del libro." },
      { dato: "inicio", texto: "Lo empezaste hace tres semanas." },
      { dato: "ultima", texto: "La última vez que lo abriste fue ayer." },
      { dato: "equipos", texto: "Lo lees en la tablet y el PC." },
      { dato: "marcas", texto: "Guarda tus subrayados y tus notas." },
    ]);
  });

  it("no enseña ninguna cifra: registrar no es mostrar", () => {
    expect(textos({ ...leyendo, marcadores: 3 }, ["la tablet"]).join(" ")).not.toMatch(/\d/);
  });

  it("sin empezar, dejado y terminado se dicen distinto", () => {
    expect(textos(vacia)).toEqual(["Todavía no lo has empezado."]);
    expect(textos({ ...leyendo, estado: "dejado", ultimoDia: "2026-02-10", empezadoEl: "2026-01-05", subrayados: 0, notas: 0 })).toEqual([
      "Lo dejaste en «La casa», hacia la mitad del libro.", "Lo empezaste en enero.", "La última vez que lo abriste fue en febrero.",
    ]);
    expect(textos({ ...leyendo, estado: "terminado", terminadoEl: "2026-06-10", subrayados: 0, notas: 0 }))
      .toEqual(["Lo empezaste hace tres semanas.", "Lo terminaste hoy."]);
  });

  it("no repite lo que pasó el mismo día ni inventa un lugar que no conoce", () => {
    expect(textos({ ...vacia, estado: "leyendo", empezadoEl: "2026-06-10", ultimoDia: "2026-06-10" })).toEqual(["Lo empezaste hoy."]);
    expect(textos({ ...vacia, estado: "terminado", empezadoEl: "2026-06-10", ultimoDia: "2026-06-10", terminadoEl: "2026-06-10" }))
      .toEqual(["Lo terminaste hoy."]);
  });
});

describe("Los datos del libro en palabras", () => {
  it("estima las páginas a 1800 caracteres cada una", () => {
    expect(estimarPaginas(1800 * 250)).toBe(250);
    expect(estimarPaginas(10)).toBe(1);
  });

  it("siempre dice si las páginas son reales o estimadas", () => {
    expect(textoPaginas({ cuantas: 317, reales: true })).toBe("317 páginas en papel");
    expect(textoPaginas({ cuantas: 317, reales: false })).toBe("≈ 320 páginas (estimadas)");
    expect(textoPaginas({ cuantas: 1, reales: false })).toBe("≈ 1 página (estimada)");
  });

  it("nombra el idioma y el tamaño, y aguanta un código raro", () => {
    expect(nombreIdioma("es")).toBe("español");
    expect(nombreIdioma("no es un idioma")).toBe("no es un idioma");
    expect(textoTamano(1_258_291)).toBe("1,2 MB");
    expect(textoTamano(2124)).toBe("2 kB");
  });
});

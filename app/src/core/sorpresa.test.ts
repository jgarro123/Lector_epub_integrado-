import { describe, expect, it } from "vitest";
import { crearSubrayado, type Nota } from "./notas";
import { elegirNota, haceCuanto, puedeEncontrarte, relato } from "./sorpresa";

const AHORA = new Date(2026, 11, 22, 12);
const hace = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000).toISOString();
const ancla = { cfi: "epubcfi(/6/2)", fraccion: 0.5, cita: "El mar estaba en calma", prefijo: "", sufijo: "" };
const nota = (id: string, dias: number, cambios: Partial<Nota> = {}): Nota => ({
  ...crearSubrayado({ libroId: "l", dispositivoId: "pc", id, ancla, color: "#f2ca52" }), creadoEn: hace(dias), ...cambios,
});
// Un azar con semilla: siempre la misma serie, para que las estadísticas no dependan del día.
function sembrado(semilla = 7) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const serie = (...valores: number[]) => () => valores.shift() ?? 0;
const NINGUNA = new Map<string, string>();
// Suficientes para que las proporciones se vean claras, sin hacer lenta la verificación.
const SORTEOS = 3000;
const edades = (notas: Nota[]) => {
  const azar = sembrado();
  return Array.from({ length: SORTEOS }, () =>
    Number(elegirNota(notas, NINGUNA, AHORA, azar, { descansoDias: 0 })!.id));
};

// Repiten miles de sorteos. Con el PC ocupado pasaban de los 5 segundos que da Vitest sin estar mal.
describe("elegir una nota", { timeout: 30_000 }, () => {
  it("el primer azar decide entre lo reciente y toda la historia", () => {
    const notas = Array.from({ length: 1001 }, (_, i) => nota(String(i), i));
    expect(elegirNota(notas, NINGUNA, AHORA, serie(0.1, 0.5))!.id).toBe("28");
    expect(elegirNota(notas, NINGUNA, AHORA, serie(0.5, 0))!.id).toBe("0");
    // u = 1 − (1 − 0,5)^(1 / 0,7) = 0,6285
    expect(elegirNota(notas, NINGUNA, AHORA, serie(0.5, 0.5))!.id).toBe("629");
  });

  it("en tres años, el pasado pesa más y lo reciente conserva su sitio", () => {
    const salidas = edades(Array.from({ length: 1095 }, (_, i) => nota(String(i), i)));
    const parte = (si: (e: number) => boolean) => salidas.filter(si).length / salidas.length;
    expect(parte(e => e <= 56)).toBeGreaterThan(0.19);
    expect(parte(e => e <= 56)).toBeLessThan(0.27);
    expect(parte(e => e > 547)).toBeGreaterThan(0.45);
    expect(parte(e => e > 547)).toBeLessThan(0.53);
    for (let t = 0; t < 12; t++) expect(parte(e => Math.floor(e / 91.3) === t)).toBeGreaterThan(0);
  });

  it("un mes con 300 notas no ahoga a un año con 10", () => {
    const mes = Array.from({ length: 300 }, (_, i) => nota(String(500 + i / 10), 500 + i / 10));
    const ano = Array.from({ length: 10 }, (_, i) => nota(String(100 + i * 36), 100 + i * 36));
    const delMes = edades([...mes, ...ano]).filter(e => e >= 500).length / SORTEOS;
    expect(delMes).toBeLessThan(0.35);
  });

  it("con una historia corta, todos los días valen igual", () => {
    const salidas = edades(Array.from({ length: 41 }, (_, i) => nota(String(i), i)));
    const mitad = salidas.filter(e => e < 20).length / salidas.length;
    expect(mitad).toBeGreaterThan(0.44);
    expect(mitad).toBeLessThan(0.53);
  });

  it("deja descansar a las vistas hace poco y nunca repite la última", () => {
    const [a, b, c] = [nota("a", 400), nota("b", 399), nota("c", 1)];
    const vistas = new Map([["a", hace(10)], ["b", hace(2)]]);
    for (let r = 0; r < 1; r += 0.1) expect(elegirNota([a, b, c], vistas, AHORA, () => r)!.id).toBe("c");
    // Si todas descansan, cualquiera menos la última.
    vistas.set("c", hace(0));
    for (let r = 0; r < 1; r += 0.1) expect(elegirNota([a, b, c], vistas, AHORA, () => r)!.id).not.toBe("c");
    expect(elegirNota([a], new Map([["a", hace(0)]]), AHORA)).toBeUndefined();
    expect(elegirNota([], NINGUNA, AHORA)).toBeUndefined();
  });

  it("un subrayado solo vale lo mismo que uno comentado de la misma fecha", () => {
    const dos = [nota("1", 90), nota("2", 90, { contenido: "Una idea" })];
    const solos = edades(dos).filter(e => e === 1).length / SORTEOS;
    expect(solos).toBeGreaterThan(0.45);
    expect(solos).toBeLessThan(0.55);
  });

  it("solo salen notas propias que tengan algo que leer", () => {
    expect(puedeEncontrarte(nota("a", 1))).toBe(true);
    expect(puedeEncontrarte(nota("a", 1, { tipo: "marcador" }))).toBe(false);
    expect(puedeEncontrarte(nota("a", 1, { tipo: "marcador", contenido: "Retomar" }))).toBe(true);
    expect(puedeEncontrarte(nota("a", 1, { tipo: "nota_libro", ancla: undefined, contenido: "Todo" }))).toBe(true);
    expect(puedeEncontrarte(nota("a", 1, { borrado: true }))).toBe(false);
    expect(puedeEncontrarte(nota("a", 1, { autor: "claude", contenido: "Hola" }))).toBe(false);
  });
});

describe("la historia de la nota", () => {
  const dia = (a: number, m: number, d: number, h = 12) => new Date(a, m - 1, d, h).toISOString();
  it.each([
    [dia(2026, 12, 22, 1), "hoy"], [dia(2026, 12, 23), "hoy"], [dia(2026, 12, 21, 23), "ayer"],
    [dia(2026, 12, 19), "hace tres días"], [dia(2026, 12, 14), "hace una semana"],
    [dia(2026, 12, 1), "hace tres semanas"], [dia(2026, 3, 4), "en marzo"],
    [dia(2025, 11, 4), "en noviembre del año pasado"], [dia(2024, 12, 30), "hace más de un año, en diciembre"],
    [dia(2024, 3, 4), "hace dos años, en marzo"], [dia(2025, 12, 22), "un día como hoy, hace un año"],
    [dia(2020, 12, 22), "un día como hoy, hace seis años"],
  ])("%s es «%s»", (iso, texto) => expect(haceCuanto(iso, AHORA)).toBe(texto));

  it("en enero, diciembre fue hace unas semanas", () => {
    expect(haceCuanto(dia(2026, 12, 20), new Date(2027, 0, 5))).toBe("hace dos semanas");
  });

  it("dice qué hiciste, dónde y en qué equipo, sin una sola cifra", () => {
    const vieja = { creadoEn: dia(2024, 3, 4) };
    expect(relato(nota("a", 0, vieja), AHORA, "la tablet"))
      .toBe("Lo subrayaste hace dos años, en marzo, hacia la mitad del libro. Leías en la tablet.");
    expect(relato(nota("a", 0, { ...vieja, contenido: "Una idea" }), AHORA))
      .toBe("La escribiste hace dos años, en marzo, hacia la mitad del libro.");
    expect(relato(nota("a", 0, { ...vieja, tipo: "nota_capitulo", capitulo: "Junto al río" }), AHORA))
      .toBe("La escribiste hace dos años, en marzo, sobre «Junto al río».");
    expect(relato(nota("a", 1, { tipo: "nota_libro", ancla: undefined }), AHORA)).toBe("La escribiste ayer, en el cuaderno del libro.");
    expect(relato(nota("a", 1, { tipo: "nota_libro", capitulo: "Junto al río", capituloCfi: "x" }), AHORA)).toBe("La escribiste ayer, en el cuaderno de «Junto al río».");
    for (let f = 0; f <= 1; f += 0.05) {
      expect(relato(nota("a", 700, { ancla: { ...ancla, fraccion: f } }), AHORA)).not.toMatch(/\d/);
    }
  });
});

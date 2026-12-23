import { describe, expect, it } from "vitest";
import { construirFichero, epocaDe, faltanLibros, filtrarFichero } from "./fichero";
import { crearEntradaCuaderno, crearMarcador, crearNotaMargen, crearSubrayado, type Nota } from "./notas";

const AHORA = new Date(2026, 11, 22, 12);
const LIBROS = new Map([["q", { titulo: "Don Quijote", autor: "Cervantes" }], ["f", { titulo: "El faro", autor: "" }]]);
const ancla = { cfi: "epubcfi(/6/2)", fraccion: 0.5, cita: "  los molinos\n de viento ", prefijo: "", sufijo: "" };
const base = (id: string, libroId = "q") => ({ id, libroId, dispositivoId: "pc", ancla, ahora: AHORA });
const subrayado = (id: string, cambios: Partial<Nota> = {}): Nota => ({ ...crearSubrayado({ ...base(id), color: "#f2ca52" }), ...cambios });
const construir = (notas: Nota[], conTinta: (n: Nota) => boolean = () => false) => construirFichero(notas, LIBROS, conTinta, AHORA);
const ids = (fichas: { nota: Nota }[]) => fichas.map(f => f.nota.id);

describe("epocaDe", () => {
  const de = (...f: [number, number, number, number?]) => epocaDe(new Date(...f).toISOString(), AHORA);
  it("nombra hoy y ayer por el día del calendario, no por las horas", () => {
    expect(de(2026, 11, 22, 0)).toEqual({ epoca: "Hoy", dia: "" });
    expect(de(2026, 11, 21, 23)).toEqual({ epoca: "Ayer", dia: "" });
  });
  it("lo demás va por su mes, con el año si es otro", () => {
    expect(de(2026, 11, 20)).toEqual({ epoca: "Diciembre", dia: "20 de diciembre" });
    expect(de(2025, 11, 31)).toEqual({ epoca: "Diciembre de 2025", dia: "31 de diciembre" });
  });
  it("una fecha futura, de otro equipo con el reloj adelantado, es de hoy", () => {
    expect(de(2026, 11, 24).epoca).toBe("Hoy");
  });
});

describe("construirFichero", () => {
  it("reúne todos los libros, de lo más reciente a lo más antiguo", () => {
    const fichas = construir([
      subrayado("vieja", { creadoEn: "2025-01-01T00:00:00.000Z" }), subrayado("nueva", { creadoEn: "2026-12-01T00:00:00.000Z" }),
      subrayado("media", { creadoEn: "2026-05-01T00:00:00.000Z", libroId: "f" }),
    ]);
    expect(ids(fichas)).toEqual(["nueva", "media", "vieja"]);
    expect(fichas[1].titulo).toBe("El faro");
    expect(fichas[0].cita).toBe("los molinos de viento");
  });

  it("entra todo lo que tiene algo que mostrar, también un marcador solo", () => {
    const margen = (id: string) => ({ ...crearNotaMargen(base(id)), ancla: { ...ancla, cita: "" } });
    const notas = [
      subrayado("sola"), { ...crearMarcador({ ...base("marcador"), capitulo: "I" }), ancla: { ...ancla, cita: "" } },
      { ...crearEntradaCuaderno(base("entrada")), ancla, enlaces: ["sola"] }, margen("en blanco"), margen("a mano"),
    ];
    const fichas = construir(notas, n => n.id === "a mano");
    expect(ids(fichas).sort()).toEqual(["a mano", "entrada", "marcador", "sola"]);
    expect(fichas.find(f => f.nota.id === "entrada")!.cita).toBe("los molinos de viento");
    expect(fichas.find(f => f.nota.id === "a mano")).toMatchObject({ aMano: true, tieneNota: true });
  });

  it("deja fuera las borradas, las de Claude, las consultas y las de libros que no están aquí", () => {
    expect(construir([
      subrayado("a", { borrado: true }), subrayado("b", { autor: "claude" }), subrayado("c", { tipo: "consulta" }), subrayado("d", { libroId: "otro" }),
    ])).toEqual([]);
  });
});

describe("faltanLibros", () => {
  const faltan = (...notas: Nota[]) => faltanLibros(notas, LIBROS, () => false);
  it("avisa si hay notas de un libro que no está en este equipo", () => {
    expect(faltan(subrayado("a"))).toBe(false);
    expect(faltan(subrayado("a"), subrayado("b", { libroId: "otro" }))).toBe(true);
  });
  it("no cuenta lo que tampoco se mostraría si el libro estuviera", () => {
    const enBlanco = { ...crearEntradaCuaderno(base("c", "otro")), ancla: undefined };
    expect(faltan(subrayado("a", { libroId: "otro", borrado: true }), subrayado("b", { libroId: "otro", autor: "claude" }), enBlanco)).toBe(false);
  });
});

describe("filtrarFichero", () => {
  const fichas = construir([
    subrayado("comentada", { contenido: "Los **gigantes** eran árboles" }), subrayado("sola", { libroId: "f" }),
    crearMarcador({ ...base("marcador"), capitulo: "Capítulo VIII" }), { ...crearEntradaCuaderno(base("entrada")), contenido: "Resumen" },
  ]);
  const buscar = (filtros: Parameters<typeof filtrarFichero>[1]) => ids(filtrarFichero(fichas, filtros)).sort();

  it("busca sin tildes ni mayúsculas en la cita, el texto, el capítulo y el libro", () => {
    expect(buscar({ texto: "ARBOLES" })).toEqual(["comentada"]);
    expect(buscar({ texto: "capitulo viii" })).toEqual(["marcador"]);
    expect(buscar({ texto: "cervantes" })).toEqual(["comentada", "entrada", "marcador"]);
    expect(buscar({ texto: "  " })).toHaveLength(4);
  });
  it("las palabras valen en cualquier orden y en partes distintas", () => {
    expect(buscar({ texto: "faro molinos" })).toEqual(["sola"]);
    expect(buscar({ texto: "faro gigantes" })).toEqual([]);
  });
  it("busca también en lo que el recorte dejó fuera", () => {
    const [larga] = construir([subrayado("larga", { contenido: "palabra ".repeat(80) + "escondida" })]);
    expect(larga.texto).not.toContain("escondida");
    expect(filtrarFichero([larga], { texto: "escondida" })).toHaveLength(1);
  });
  it("filtra por libro y suma los tipos; un subrayado comentado también es una nota", () => {
    expect(buscar({ libroId: "f" })).toEqual(["sola"]);
    expect(buscar({ tipos: ["subrayados"] })).toEqual(["comentada", "sola"]);
    expect(buscar({ tipos: ["notas", "marcadores"] })).toEqual(["comentada", "marcador"]);
    expect(buscar({ tipos: ["cuaderno"], libroId: "f" })).toEqual([]);
  });
});

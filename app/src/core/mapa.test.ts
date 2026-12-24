import { describe, expect, it } from "vitest";
import { construirMapa, finDeTramo, filtrarMapa, marcasDeRegla, ordenarPorFecha } from "./mapa";
import { crearEntradaDeLugar, prepararEntrada } from "./cuadernos";
import type { Nota } from "./notas";

const capitulos = [
  { etiqueta: "Uno", fraccion: 0, href: "uno.html" },
  { etiqueta: "Dos", fraccion: 0.5, href: "dos.html" },
];
function nota(id: number, tipo: Nota["tipo"], f = 0, contenido = ""): Nota {
  return {
    id: String(id), tipo, libroId: "libro", autor: "yo", dispositivoId: "pc", contenido,
    enlaces: [], etiquetas: [], version: 1, schemaVersion: 1, borrado: false,
    creadoEn: new Date(id * 1000).toISOString(), actualizadoEn: new Date(0).toISOString(),
    ancla: tipo === "nota_libro" ? undefined : { cfi: "pos", fraccion: f, cita: "El océano", prefijo: "", sufijo: "" },
  };
}
const notas = [
  { ...nota(1, "subrayado", 0.2), color: "#ff0", estilo: "linea" as const },
  nota(2, "nota_margen", 0.1, "Un _árbol_"),
  nota(3, "marcador", 1),
  nota(4, "nota_libro", 0, "Primera"),
  nota(5, "nota_capitulo", 0.7, "Capítulo"),
  { ...nota(6, "subrayado", 0.5, "La **brújula**"), color: "#Fa0" },
  nota(7, "nota_libro", 0, "Segunda"),
  nota(8, "marcador", 0.8, "Aquí"),
];
const mapa = construirMapa(notas, capitulos);
const ids = (m: typeof mapa) => ordenarPorFecha(m).map(f => f.notaId);

describe("mapa de un libro", () => {
  it("ordena y agrupa por posición, incluye el final y lleva las notas de capítulo al inicio", () => {
    const [uno, dos] = mapa.capitulos;
    expect(uno).toMatchObject({ etiqueta: "Uno", desde: 0, hasta: 0.5 });
    expect(uno.marcas.map(m => m.notaId)).toEqual(["2", "1"]);
    expect(dos.marcas.map(m => [m.notaId, m.fraccion])).toEqual([["5", 0.5], ["6", 0.5], ["8", 0.8], ["3", 1]]);
    expect(notas[4].ancla?.fraccion).toBe(0.7);
  });

  it("excluye otras obras, borrados, consultas y marcas sin ancla", () => {
    const otras = [
      { ...nota(1, "nota_libro"), libroId: "otro" }, { ...nota(2, "marcador"), borrado: true },
      { ...nota(3, "nota_margen"), ancla: undefined }, nota(4, "consulta"), nota(5, "subrayado"),
    ];
    expect(ids(construirMapa(otras, [], "libro"))).toEqual(["5"]);
  });

  it("mantiene aparte el cuaderno y usa la fecha de creación, incluso en la lista plana", () => {
    expect(mapa.cuaderno.map(m => m.notaId)).toEqual(["7", "4"]);
    expect(ids(mapa)).toEqual(["8", "7", "6", "5", "4", "3", "2", "1"]);
    expect(ordenarPorFecha(mapa)[0].capitulo).toBe("Dos");
  });

  it("sin índice hay un solo grupo y las posiciones sin capítulo previo se conservan", () => {
    expect(construirMapa([], []).capitulos).toEqual([{ etiqueta: "", desde: 0, hasta: 1, marcas: [] }]);
    expect(construirMapa(notas, [capitulos[1]]).capitulos[0].marcas).toHaveLength(2);
  });

  it("recorta la ficha, quita Markdown y busca también más allá del recorte", () => {
    const n = nota(1, "subrayado", 0.2, "- **norte** " + "x".repeat(90) + " BRÚJULA");
    n.ancla!.cita = "y".repeat(150) + " océano";
    const m = construirMapa([n], []);
    const ficha = m.capitulos[0].marcas[0];
    expect(ficha.cita).toHaveLength(120);
    expect(ficha.extracto).toHaveLength(80);
    expect(ficha.extracto).toMatch(/^norte x+…$/);
    for (const texto of ["oceano", "brujula"]) expect(ids(filtrarMapa(m, { texto }))).toEqual(["1"]);
  });

  it("combina filtros y conserva las categorías que se solapan", () => {
    expect(ids(filtrarMapa(mapa, { tipos: ["notas"] }))).toEqual(["6", "5", "2"]);
    expect(ids(filtrarMapa(mapa, { tipos: ["subrayados"] }))).toEqual(["6", "1"]);
    expect(ids(filtrarMapa(mapa, { tipos: ["cuaderno", "marcadores"] }))).toEqual(["8", "7", "4", "3"]);
    expect(ids(filtrarMapa(mapa, { colores: ["#fa0"], tipos: ["notas"], texto: "BRUJULA" }))).toEqual(["6"]);
    expect(ids(filtrarMapa(mapa, { colores: ["#ff0"], tipos: ["notas"] }))).toEqual([]);
    expect(ids(filtrarMapa(mapa, { texto: "ARBOL" }))).toEqual(["2"]);
  });

  it("la regla solo contiene marcas situadas y distingue el subrayado sin texto", () => {
    const marcas = marcasDeRegla(mapa);
    expect(marcas).toHaveLength(6);
    expect(marcas[1]).toEqual({ tipo: "subrayado", fraccion: 0.2, color: "#ff0", tieneNota: false });
    expect(marcas[3].tieneNota).toBe(true);
  });
});

describe("fin del tramo", () => {
  const ancla = { fraccion: 0.2, cita: "abcde" };
  it("usa el extremo de la última parte y da longitud a las selecciones de una página", () => {
    expect(finDeTramo({ ...ancla, fraccionFin: 0.6 }, 100)).toBe(0.6);
    expect(finDeTramo({ ...ancla, fraccionFin: 0.2 }, 100)).toBe(0.25);
  });
  it("estima el final de citas antiguas incluso si falla la lectura de las secciones", () => {
    expect(finDeTramo(ancla, 100)).toBe(0.25);
    expect(finDeTramo(ancla, 0)).toBe(0.2);
  });
  it("respeta la extensión de una cita larga y el límite del libro", () => {
    expect(finDeTramo({ ...ancla, cita: "x".repeat(750) }, 1000)).toBeCloseTo(0.95);
    expect(finDeTramo({ ...ancla, cita: "x".repeat(900) }, 1000)).toBe(1);
  });

  it("una nota solo con tinta cuenta como nota y se señala", () => {
    const n = { ...notas.find(x => x.tipo === "subrayado")!, contenido: "" };
    const marca = (conTinta: boolean) => construirMapa([n], [], undefined, () => conTinta).capitulos[0].marcas[0];
    expect(marca(false)).toMatchObject({ tieneNota: false, aMano: false });
    expect(marca(true)).toMatchObject({ tieneNota: true, aMano: true });
  });
});

describe("pasajes con su nota en un cuaderno", () => {
  const pasaje = nota(1, "subrayado", 0.2);
  const entrada = (contenido: string) => ({ ...prepararEntrada([pasaje],
    { pasaje, cuaderno: "capitulo", capitulo: { cfi: "uno", etiqueta: "Uno" } }, contenido, { dispositivoId: "pc" }), id: "e" });

  it("el pasaje cuenta como comentado y la entrada dice de qué capítulo es, sin otra marca en la regla", () => {
    const m = construirMapa([pasaje, entrada("La **brújula**")], capitulos);
    expect(m.capitulos[0].marcas).toHaveLength(1);
    expect(m.capitulos[0].marcas[0]).toMatchObject({ notaId: "1", tieneNota: true, enCuaderno: "La brújula" });
    expect(m.cuaderno).toEqual([expect.objectContaining({ notaId: "e", deCapitulo: "Uno", cita: "El océano" })]);
    expect(filtrarMapa(m, { tipos: ["notas"] }).capitulos[0].marcas).toHaveLength(1);
  });

  it("escrita solo a mano también cuenta, y vacía no", () => {
    const con = (tinta: boolean) => construirMapa([pasaje, entrada("")], capitulos, "libro", n => tinta && n.id === "e").capitulos[0].marcas[0];
    expect(con(true)).toMatchObject({ tieneNota: true, enCuaderno: "" });
    expect(con(false)).toMatchObject({ tieneNota: false });
    expect(con(false)).not.toHaveProperty("enCuaderno");
  });
});

describe("lo escrito a mano, y dónde vive", () => {
  const pasaje = nota(1, "subrayado", 0.2);
  const en = (id: string, cuaderno: "capitulo" | "libro") => ({ ...prepararEntrada([pasaje],
    { pasaje, cuaderno, capitulo: { cfi: "uno", etiqueta: "Uno" } }, "", { dispositivoId: "pc" }), id });
  const mapaCon = (notas: Nota[], ...conTinta: string[]) => construirMapa(notas, capitulos, "libro", n => conTinta.includes(n.id));

  it("el pasaje reúne lo suyo y lo de sus entradas", () => {
    const m = mapaCon([pasaje, en("cap", "capitulo"), en("lib", "libro")], "1", "cap", "lib");
    expect(m.capitulos[0].marcas[0].manuscritas).toEqual([
      { notaId: "1", lugar: "suelta" }, { notaId: "cap", lugar: "capitulo" }, { notaId: "lib", lugar: "libro" }]);
    expect(m.cuaderno.every(e => !e.sinPasaje)).toBe(true);
    expect(mapaCon([nota(5, "nota_capitulo", 0.7)], "5").capitulos[1].marcas[0].manuscritas).toEqual([{ notaId: "5", lugar: "capitulo" }]);
  });

  it("una nota sin pasaje tiene su sitio, y no se ve mientras esté en blanco", () => {
    const nueva = { ...crearEntradaDeLugar({ libroId: "libro", dispositivoId: "pc", lugar: { cfi: "pos", fraccion: 0.7 }, capitulo: "Dos" }), id: "n", enlaces: ["n"] };
    expect(mapaCon([nueva]).cuaderno).toEqual([]);
    const [m] = mapaCon([nueva], "n").cuaderno;
    expect(m).toMatchObject({ aMano: true, sinPasaje: { capitulo: 1, fraccion: 0.7 } });
    expect(m.cita).toMatch(/ · Dos$/);
    expect(mapaCon([{ ...nueva, contenido: "Tecleada después" }]).cuaderno).toHaveLength(1);
  });

  it("si se borró el subrayado, la entrada ocupa su lugar del libro", () => {
    const m = mapaCon([{ ...pasaje, borrado: true }, en("lib", "libro")], "lib");
    expect(m.capitulos[0].marcas).toEqual([]);
    expect(m.cuaderno[0]).toMatchObject({ notaId: "lib", sinPasaje: { capitulo: 0, fraccion: 0.2 } });
    expect(marcasDeRegla(m)).toEqual([]);
  });
});

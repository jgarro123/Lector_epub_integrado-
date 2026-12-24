import { describe, expect, it } from "vitest";
import {
  crearEntradaDeLugar, cuadernoDeEntrada, entradaDePasaje, entradasDeCapitulo, esDeLugar, esEntradaEnlazada, mudarTexto, nombreDeLugar, pasajeDe, prepararEntrada, puedeIrACuaderno,
} from "./cuadernos";
import { borrarNota, crearEntradaCuaderno, crearMarcador, crearSubrayado, cuadernoDelLibro, editarNota, type Nota } from "./notas";

const libroId = "ab".repeat(32);
const ahora = new Date("2026-12-23T10:00:00.000Z");
const datos = { dispositivoId: "tablet", ahora };
const ancla = (n: number) => ({ cfi: `epubcfi(/6/4!/4/${n})`, fraccion: n / 10, cita: "adarga antigua", prefijo: "", sufijo: "" });
const subrayado = (id: string, n = 2, contenido = "") => ({
  ...crearSubrayado({ libroId, dispositivoId: "tablet", id, ancla: ancla(n), color: "#abcdef", ahora: new Date(0) }), contenido,
});
const capitulo = { cfi: "epubcfi(/6/4)", etiqueta: "Capítulo 1" };
const sinTinta = () => false;

describe("entradas de cuaderno con enlace", () => {
  it("recuerda el pasaje, su lugar y el capítulo", () => {
    const pasaje = subrayado("p");
    const entrada = prepararEntrada([pasaje], { pasaje, cuaderno: "capitulo", capitulo }, "Una idea", datos);
    expect(entrada).toMatchObject({
      tipo: "nota_libro", enlaces: ["p"], ancla: pasaje.ancla, capitulo: "Capítulo 1", capituloCfi: capitulo.cfi, contenido: "Una idea", version: 1,
    });
    expect(entrada.ancla).not.toBe(pasaje.ancla);
    expect([esEntradaEnlazada(entrada), cuadernoDeEntrada(entrada)]).toEqual([true, "capitulo"]);

    const delLibro = prepararEntrada([pasaje], { pasaje, cuaderno: "libro", capitulo }, "", datos);
    expect(cuadernoDeEntrada(delLibro)).toBe("libro");
    expect(delLibro).not.toHaveProperty("capituloCfi");
    // Cada una en su cuaderno, y las de antes conviven con las nuevas.
    const suelta = crearEntradaCuaderno({ libroId, dispositivoId: "tablet" });
    expect(esEntradaEnlazada(suelta)).toBe(false);
    expect(cuadernoDelLibro([entrada, delLibro, suelta], libroId)).toHaveLength(2);
    expect(entradasDeCapitulo([entrada, delLibro, suelta], capitulo.cfi)).toEqual([entrada]);
  });

  it("dos capítulos con el mismo título no se mezclan, y dentro de uno manda el orden del libro", () => {
    const pasajes = [subrayado("lejos", 8), subrayado("cerca", 3), subrayado("otro", 5)];
    const en = (pasaje: Nota, cfi: string) => prepararEntrada(pasajes, { pasaje, cuaderno: "capitulo", capitulo: { cfi, etiqueta: "Parte" } }, "x", datos);
    const todas = [en(pasajes[0], "a"), en(pasajes[1], "a"), en(pasajes[2], "b")];
    expect(entradasDeCapitulo(todas, "a").flatMap(n => n.enlaces)).toEqual(["cerca", "lejos"]);
    expect(entradasDeCapitulo(todas, "b").flatMap(n => n.enlaces)).toEqual(["otro"]);
  });

  it("volver a elegir un cuaderno da la misma entrada, también si se había borrado", () => {
    const pasaje = subrayado("p");
    const lugar = { pasaje, cuaderno: "libro" as const };
    const primera = prepararEntrada([pasaje], lugar, "Una idea", datos);
    expect(prepararEntrada([pasaje, primera], lugar, "", datos)).toBe(primera);
    const borrada = borrarNota(primera, ahora);
    const otra = prepararEntrada([pasaje, borrada], lugar, "", datos);
    // El id es el que lleva escrito el enlace de la hoja en Las notas.
    expect(otra).toMatchObject({ id: primera.id, borrado: false, contenido: "", version: 3, creadoEn: primera.creadoEn });
  });

  it("si dos dispositivos crearon cada uno la suya, siempre se elige la misma y antes la que tiene texto", () => {
    const pasaje = subrayado("p");
    const crear = (minuto: number, contenido: string) =>
      prepararEntrada([pasaje], { pasaje, cuaderno: "libro" }, contenido, { ...datos, ahora: new Date(ahora.getTime() + minuto * 60_000) });
    const [vacia, a, b] = [crear(0, ""), crear(1, "tablet"), crear(2, "celular")];
    expect(entradaDePasaje([b, vacia, a], "p", "libro")).toBe(a);
    expect(entradaDePasaje([a, vacia, b], "p", "libro")).toBe(a);
  });

  it("los marcadores y las notas de Claude se quedan donde están", () => {
    expect(puedeIrACuaderno(subrayado("p"))).toBe(true);
    expect(puedeIrACuaderno({ ...subrayado("p"), autor: "claude" })).toBe(false);
    expect(puedeIrACuaderno(crearMarcador({ libroId, dispositivoId: "tablet", ancla: ancla(1), capitulo: "I" }))).toBe(false);
  });
});

describe("mudar el texto de una nota", () => {
  /** Aplica lo que se guardaría, como hace la base de datos. */
  const aplicar = (notas: Nota[], cambios: Nota[]) => [...new Map([...notas, ...cambios].map(n => [n.id, n])).values()];
  const textos = (notas: Nota[]) => notas.filter(n => !n.borrado && n.contenido).map(n => [n.tipo, !!n.capituloCfi, n.contenido]);

  it("recorre los tres destinos y vuelve sin perder ni repetir el texto", () => {
    const pasaje = subrayado("p", 2, "Mi idea");
    let notas: Nota[] = [pasaje];
    const ir = (de: "suelta" | "capitulo" | "libro", a: typeof de) => {
      const cambios = mudarTexto(notas, { pasaje, capitulo, de, a }, sinTinta, datos);
      expect(cambios).toHaveLength(2);
      notas = aplicar(notas, cambios);
      expect(textos(notas)).toHaveLength(1);
    };
    ir("suelta", "capitulo");
    expect(textos(notas)).toEqual([["nota_libro", true, "Mi idea"]]);
    const id = entradaDePasaje(notas, "p", "capitulo")!.id;
    ir("capitulo", "libro");
    expect(textos(notas)).toEqual([["nota_libro", false, "Mi idea"]]);
    ir("libro", "suelta");
    expect(textos(notas)).toEqual([["subrayado", false, "Mi idea"]]);
    ir("suelta", "capitulo");
    expect(entradaDePasaje(notas, "p", "capitulo")!.id).toBe(id);
    expect(notas).toHaveLength(3); // no van quedando entradas nuevas en cada vuelta
  });

  it("no toca nada si hay tinta donde está, si allí ya hay texto o si no hay nada que mudar", () => {
    const pasaje = subrayado("p", 2, "Mi idea");
    const lugar = { pasaje, capitulo, de: "suelta" as const, a: "libro" as const };
    expect(mudarTexto([pasaje], lugar, () => true, datos)).toEqual([]);
    const entrada = prepararEntrada([pasaje], { pasaje, cuaderno: "libro" }, "Otra idea", datos);
    expect(mudarTexto([pasaje, entrada], lugar, sinTinta, datos)).toEqual([]);
    expect(mudarTexto([{ ...pasaje, contenido: "" }], lugar, sinTinta, datos)).toEqual([]);
    expect(mudarTexto([borrarNota(pasaje)], lugar, sinTinta, datos)).toEqual([]);
  });

  it("muda lo que está guardado, no la copia que tenía la pantalla", () => {
    const pasaje = subrayado("p", 2, "Viejo");
    const cambios = mudarTexto([editarNota(pasaje, { contenido: "Nuevo" })], { pasaje, de: "suelta", a: "libro" }, sinTinta, datos);
    expect(cambios[0].contenido).toBe("Nuevo");
  });

  it("borrar el subrayado deja la entrada con su lugar en el libro", () => {
    const pasaje = subrayado("p");
    const entrada = prepararEntrada([pasaje], { pasaje, cuaderno: "libro" }, "Una idea", datos);
    const notas = [borrarNota(pasaje), entrada];
    expect(cuadernoDelLibro(notas, libroId)).toEqual([entrada]);
    expect(entrada.ancla.cfi).toBe(pasaje.ancla!.cfi);
  });
});

describe("una nota a mano sin pasaje", () => {
  const lugar = { cfi: "epubcfi(/6/4!/4/2)", fraccion: 0.4 };
  const nueva = crearEntradaDeLugar({ libroId, ...datos, lugar, capitulo: "Capítulo 3", capituloCfi: "epubcfi(/6/4)" });

  it("lleva su lugar y su fecha, sin inventar una cita ni un subrayado", () => {
    expect(nueva).toMatchObject({ tipo: "nota_libro", contenido: "", ancla: { ...lugar, cita: "" }, capitulo: "Capítulo 3" });
    expect(nombreDeLugar({ ...nueva, creadoEn: "2026-12-23T15:00:00.000Z" })).toBe("23 de diciembre de 2026 · Capítulo 3");
    expect([esDeLugar(nueva), pasajeDe(nueva), cuadernoDeEntrada(nueva)]).toEqual([true, undefined, "capitulo"]);
  });

  it("para las versiones instaladas es una entrada enlazada: no la borran por estar en blanco", () => {
    // Así decide la 0.10.0 qué entradas respeta al cerrarlas sin texto.
    expect(nueva.enlaces.length > 0 && !!nueva.ancla).toBe(true);
    expect(esEntradaEnlazada(nueva)).toBe(true);
  });

  it("no se confunde con la entrada de un pasaje", () => {
    const pasaje = subrayado("p");
    const suya = prepararEntrada([pasaje, nueva], { pasaje, cuaderno: "capitulo", capitulo }, "x", datos);
    expect(suya.id).not.toBe(nueva.id);
    expect([esDeLugar(suya), pasajeDe(suya)]).toEqual([false, "p"]);
    expect(entradasDeCapitulo([suya, nueva], "epubcfi(/6/4)")).toHaveLength(2);
  });
});

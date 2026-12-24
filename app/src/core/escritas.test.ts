import { describe, expect, it } from "vitest";
import { prepararEntrada } from "./cuadernos";
import {
  crearEscrita, crearIndice, esCuadro, esDeLaNota, esSuHoja, etiqueta, idNotaGeneral, leerIndice, nombreDeCapitulo, paginasDeLaNota, paginasVisibles,
  tieneTinta, type Escrita, type PaginaEscrita,
} from "./escritas";
import { crearEntradaCuaderno, crearMarcador, crearNotaCapitulo, crearSubrayado, estaVacia } from "./notas";
import { tramosDeEnlace } from "./tramos";

const libroId = "ab".repeat(32);
const datos = { libroId, dispositivoId: "tablet" };
const ancla = { cfi: "epubcfi(/6/4)", fraccion: 0, cita: "texto", prefijo: "", sufijo: "" };
const valido = /^[a-z0-9-]{1,100}$/;

describe("a qué hoja le corresponde cada nota", () => {
  it("un pasaje usa el id de su nota, también si es un marcador", async () => {
    const subrayado = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    expect(await crearEscrita(subrayado)).toMatchObject({
      tipo: "pasaje", notaId: subrayado.id, cuadernoId: "milector-pasaje-" + subrayado.id, vista: false,
    });
    expect((await crearEscrita(crearMarcador({ ...datos, ancla, capitulo: "I" }))).tipo).toBe("pasaje");
  });

  it("borrar la nota de un capítulo y crear otra lleva a la misma hoja", async () => {
    const una = await crearEscrita(crearNotaCapitulo({ ...datos, ancla, capitulo: "I" }));
    const otraNota = crearNotaCapitulo({ ...datos, ancla, capitulo: "Uno" });
    const otra = await crearEscrita(otraNota);
    expect(otra.cuadernoId).toBe(una.cuadernoId);
    expect(una.cuadernoId).toMatch(/^milector-capitulo-[0-9a-f]{64}$/);
    expect(esDeLaNota(una, otraNota)).toBe(true);
    const lejos = await crearEscrita(crearNotaCapitulo({ ...datos, ancla: { ...ancla, cfi: "epubcfi(/6/6)" }, capitulo: "II" }));
    const otroLibro = await crearEscrita(crearNotaCapitulo({ ...datos, libroId: "cd".repeat(32), ancla, capitulo: "I" }));
    expect(new Set([una.cuadernoId, lejos.cuadernoId, otroLibro.cuadernoId]).size).toBe(3);
  });

  it("la clave del capítulo es la que acordaron las dos apps", async () => {
    // Fijada a mano: si cambia, las hojas ya escritas dejarían de encontrarse.
    const { cuadernoId } = await crearEscrita(crearNotaCapitulo({ ...datos, ancla, capitulo: "I" }));
    expect(cuadernoId).toBe("milector-capitulo-d459d84bdf4bc631a06c836bedbdfd809cc6bac999c75ed851e848c65186a857");
  });

  it("el cuaderno del libro tiene una sola hoja y las demás entradas no la comparten", async () => {
    const general = crearEntradaCuaderno({ ...datos, id: idNotaGeneral(libroId) });
    const e = await crearEscrita(general);
    expect(e.cuadernoId).toBe("milector-general-" + libroId);
    expect(esDeLaNota(e, general)).toBe(true);
    expect(esDeLaNota(e, crearEntradaCuaderno(datos))).toBe(false);
  });

  it("todos los ids caben en lo que acepta Las notas, y uno extraño se rechaza", async () => {
    const notas = [crearEntradaCuaderno(datos), crearNotaCapitulo({ ...datos, ancla, capitulo: "I" }), crearSubrayado({ ...datos, ancla, color: "#abcdef" })];
    for (const nota of notas) expect((await crearEscrita(nota)).cuadernoId).toMatch(valido);
    await expect(crearEscrita({ ...notas[2], id: "../Fuera" })).rejects.toThrow("no se puede enlazar");
  });
});

describe("qué se ve de una hoja", () => {
  const pagina = { paginaId: "p", marca: "1", escrita: true, estado: "activa" } as const;
  const hoja = (cambios: Partial<Escrita>): Escrita =>
    ({ cuadernoId: "c", tipo: "pasaje", libroId, vista: true, estado: "activa", paginas: [pagina], ...cambios });

  it("abrir y no escribir nada no deja tinta", () => {
    expect(tieneTinta(hoja({ paginas: [{ ...pagina, escrita: false }] }))).toBe(false);
    expect(tieneTinta(undefined)).toBe(false);
    expect(tieneTinta(hoja({}))).toBe(true);
  });

  it("una página en la papelera no se ve, pero el cuaderno entero en la papelera sí", () => {
    const tirada = { ...pagina, paginaId: "q", estado: "papelera" as const };
    expect(paginasVisibles(hoja({ paginas: [pagina, tirada] }))).toEqual([pagina]);
    expect(paginasVisibles(hoja({ estado: "papelera", paginas: [tirada] }))).toEqual([tirada]);
  });
});

describe("una nota vacía", () => {
  it("con tinta nunca está vacía", () => {
    const nota = crearMarcador({ ...datos, ancla, capitulo: "I" });
    expect(estaVacia(nota, false)).toBe(true);
    expect(estaVacia({ ...nota, contenido: "  \n" }, false)).toBe(true);
    expect(estaVacia(nota, true)).toBe(false);
    expect(estaVacia({ ...nota, contenido: "Idea" }, false)).toBe(false);
  });
});

describe("los nombres que verá Juan en Las notas", () => {
  it("quita saltos de línea y recorta", () => {
    expect(etiqueta("  El mar\n\testaba\u200b en calma ", 200, "Nota")).toBe("El mar estaba en calma");
    expect(etiqueta("abcdef", 4, "Nota")).toBe("abc…");
    expect(etiqueta(" \n", 20, "Nota")).toBe("Nota");
  });
  it("numera los capítulos para que queden en orden", () => {
    expect(nombreDeCapitulo(3, 40, "La cueva")).toBe("03 · La cueva");
    expect(nombreDeCapitulo(3, 126, "La cueva")).toBe("003 · La cueva");
    expect(nombreDeCapitulo(3, 9, undefined)).toBe("03 · Capítulo");
  });
});

describe("la hoja de una entrada con enlace", () => {
  const pasaje = crearSubrayado({ ...datos, id: "p", ancla, color: "#abcdef" });
  const entrada = (cuaderno: "capitulo" | "libro") => prepararEntrada([pasaje],
    { pasaje, cuaderno, capitulo: { cfi: ancla.cfi, etiqueta: "I" } }, "", { dispositivoId: "tablet" });
  const enlace = (enlaceId: string) => ({ enlaceId, izquierda: 0.1, arriba: 0.2, ancho: 0.5, alto: 0.05 });
  const pagina = (paginaId: string, ...ids: string[]): PaginaEscrita =>
    ({ paginaId, marca: "1", escrita: true, estado: "activa", enlaces: ids.map(enlace) });

  it("es la de su cuaderno, no una propia", async () => {
    const [cap, libro] = [entrada("capitulo"), entrada("libro")];
    const delCapitulo = await crearEscrita(cap), general = await crearEscrita(libro);
    expect(delCapitulo).toEqual(await crearEscrita(crearNotaCapitulo({ ...datos, ancla, capitulo: "I" })));
    expect(general.cuadernoId).toBe("milector-general-" + libroId);
    expect([esSuHoja(delCapitulo, cap), esSuHoja(general, cap), esSuHoja(general, libro), esSuHoja(delCapitulo, libro)])
      .toEqual([true, false, true, false]);
    // La nota del capítulo y el cuaderno a mano siguen siendo los dueños de la hoja entera.
    expect([esDeLaNota(delCapitulo, cap), esDeLaNota(general, libro)]).toEqual([false, false]);
  });

  it("solo es suya la página donde está su enlace", async () => {
    const una = entrada("libro");
    const hoja = { ...await crearEscrita(una), paginas: [pagina("a", "otra"), pagina("b", "otra", una.id), pagina("c")] };
    expect(paginasDeLaNota(hoja, una).map(p => p.paginaId)).toEqual(["b"]);
    // Con copias de la etiqueta vale la primera, y antes una hoja activa que una de la papelera.
    const copias = { ...hoja, paginas: [{ ...pagina("x", una.id), estado: "papelera" as const }, pagina("y", una.id, una.id), pagina("z", una.id)] };
    expect(paginasDeLaNota(copias, una).map(p => p.paginaId)).toEqual(["y"]);
    expect(paginasDeLaNota({ ...copias, paginas: copias.paginas.slice(0, 1) }, una).map(p => p.paginaId)).toEqual(["x"]);
    expect(paginasDeLaNota(hoja, crearEntradaCuaderno({ ...datos, id: idNotaGeneral(libroId) }))).toHaveLength(3);
  });

  it("con una cita y un cuadrito del mismo enlace, su página es la de la cita", async () => {
    const una = entrada("libro");
    const con = (id: string, forma?: "cita" | "cuadro"): PaginaEscrita => ({ ...pagina(id), enlaces: [{ ...enlace(una.id), ...(forma && { forma }) }] });
    const base = await crearEscrita(una);
    const suya = (...paginas: PaginaEscrita[]) => paginasDeLaNota({ ...base, paginas }, una).map(p => p.paginaId);
    expect(suya(con("a", "cuadro"), con("b", "cita"))).toEqual(["b"]);
    expect(suya(con("a", "cuadro"), con("b"))).toEqual(["b"]); // guardada antes de que hubiera formas
    expect(suya(con("a", "cita"), con("b", "cuadro"))).toEqual(["a"]);
    expect(suya(con("a", "cuadro"), con("b", "cuadro"))).toEqual(["a"]);
  });

  it("entre copias van antes las hojas activas que la papelera, y después cuenta la forma", async () => {
    const una = entrada("libro");
    const base = await crearEscrita(una);
    const con = (id: string, estado: "activa" | "papelera", forma: "cita" | "cuadro"): PaginaEscrita =>
      ({ ...pagina(id), estado, enlaces: [{ ...enlace(una.id), forma }] });
    // De la que menos vale a la que más: al quitar la última, manda la anterior.
    const paginas = [con("d", "papelera", "cuadro"), con("c", "papelera", "cita"), con("b", "activa", "cuadro"), con("a", "activa", "cita")];
    // También con el cuaderno entero en la papelera, que es cuando la ficha enseña sus hojas borradas.
    for (const estado of ["activa", "papelera"] as const) for (let n = 4; n > 0; n--) {
      const hoja = { ...base, estado, paginas: paginas.slice(0, n) };
      const suya = paginas[n - 1].paginaId;
      expect(paginasDeLaNota(hoja, una).map(p => p.paginaId)).toEqual([suya]);
      const visibles = paginasVisibles(hoja);
      const ficha = tramosDeEnlace(visibles, una.id)[0]?.paginaId;
      expect(ficha, estado + " " + suya).toBe(visibles.some(p => p.paginaId === suya) ? suya : undefined);
    }
  });

  it("la forma viaja en el índice, y una desconocida no lo invalida", async () => {
    const una = entrada("libro");
    const { marca: _m, ...hoja } = { marca: "", ...await crearEscrita(una), paginas: [pagina("a", una.id)] };
    const indice = JSON.parse(JSON.stringify(crearIndice("tablet", "2026-12-24T00:00:00.000Z", [hoja])));
    expect(indice.schemaVersion).toBe(1); // la 0.11.0 lo sigue leyendo
    for (const forma of ["cita", "cuadro", "nube", 7, null]) {
      indice.registros[0].paginas[0].enlaces[0].forma = forma;
      const leido = leerIndice(indice, "tablet").registros[0].paginas[0].enlaces![0];
      expect(esCuadro(leido), String(forma)).toBe(forma === "cuadro");
    }
  });

  it("los enlaces viajan en el índice, y uno que no cabe en la imagen lo invalida", async () => {
    const una = entrada("libro");
    const { marca: _m, ...hoja } = { marca: "", ...await crearEscrita(una), paginas: [pagina("a", una.id)] };
    const indice = JSON.parse(JSON.stringify(crearIndice("tablet", "2026-12-23T00:00:00.000Z", [hoja])));
    expect(leerIndice(indice, "tablet").registros[0].paginas[0].enlaces).toEqual([enlace(una.id)]);
    indice.registros[0].paginas[0].enlaces[0].ancho = 3;
    expect(() => leerIndice(indice, "tablet")).toThrow();
    delete indice.registros[0].paginas[0].enlaces; // como los escribía la versión anterior
    expect(() => leerIndice(indice, "tablet")).not.toThrow();
  });
});

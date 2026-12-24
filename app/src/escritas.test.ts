// @vitest-environment node
// El servicio de las hojas a mano, con Las notas simulada y la base de datos de mentira.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as almacen from "./almacen";
import { cargarHoja, cargarNota, guardarLibro, guardarNota, listarEscritas } from "./almacen";
import { crearEscrita, idNotaGeneral } from "./core/escritas";
import { crearEntradaCuaderno, crearNotaCapitulo, crearSubrayado } from "./core/notas";
import { Escritas } from "./escritas";
import { anotarEnCuaderno } from "./notas";
import { Ocupada, type CuadernoLeido, type EnlaceLeido, type LasNotas, type PaginaLeida, type Peticion } from "./las-notas";
import { quitarNota } from "./notas";

const libroId = "ab".repeat(32);
const datos = { libroId, dispositivoId: "tablet" };
const ancla = { cfi: "epubcfi(/6/4)", fraccion: 0, cita: "texto", prefijo: "", sufijo: "" };
const etiquetas = { libro: "Libro", nombre: "Nota" };

function simulada() {
  const s = {
    cuadernos: [] as CuadernoLeido[], paginas: {} as Record<string, PaginaLeida[]>,
    enlaces: [] as EnlaceLeido[], funciones: [] as string[], pedidas: [] as Peticion[], imagenes: [] as string[], fallan: new Map<string, Error>(),
  };
  const puente: LasNotas = {
    comprobar: async () => "lista",
    abrir: async p => { s.pedidas.push(p); return "lista"; },
    recogerVuelta: async () => undefined,
    cuadernos: async () => ({ cuadernos: s.cuadernos, funciones: s.funciones }),
    enlaces: async () => {
      const error = s.fallan.get("enlaces");
      if (error) throw error;
      return s.enlaces;
    },
    paginas: async id => s.paginas[id] ?? [],
    async imagen(id) {
      s.imagenes.push(id);
      const error = s.fallan.get(id);
      if (error) throw error;
      return new Blob([id + s.imagenes.length]);
    },
  };
  return { s, puente };
}
const pagina = (paginaId: string, marca = "1", escrita = true): PaginaLeida => ({ paginaId, marca, escrita, estado: "activa" });
const servicio = (puente?: LasNotas, alCambiar?: () => void) => new Escritas(Promise.resolve("tablet"), puente, alCambiar, 1);

beforeEach(() => new Promise<void>(listo => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const peticion = indexedDB.deleteDatabase("mi-lector");
  peticion.onsuccess = () => listo();
}));

describe("hojas escritas a mano", () => {
  it("anota la hoja antes de abrir Las notas y la recuerda en la siguiente sesión", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    puente.abrir = async p => {
      // En este momento Android puede cerrar MI lector: ya tiene que estar guardada.
      expect((await listarEscritas()).map(e => e.cuadernoId)).toEqual([p.cuadernoId]);
      s.pedidas.push(p);
      return "lista";
    };
    expect(await servicio(puente).abrir(nota, etiquetas)).toBe("lista");
    expect(s.pedidas[0]).toMatchObject({ tipo: "pasaje", yaVista: false, libroId });

    s.cuadernos = [{ cuadernoId: s.pedidas[0].cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[s.pedidas[0].cuadernoId] = [pagina("p1")];
    const otra = servicio(puente);
    await otra.refrescar();
    expect(otra.conTinta(nota)).toBe(true);
    await otra.abrir(nota, etiquetas);
    expect(s.pedidas[1]).toMatchObject({ cuadernoId: s.pedidas[0].cuadernoId, yaVista: true });

    const sinPuente = servicio();
    await sinPuente.preparadas();
    expect(sinPuente.conTinta(nota)).toBe(true);
    expect(await cargarHoja("p1")).toBeInstanceOf(Blob);
  });

  it("envía la portada del libro y, si no se puede leer, abre la nota sin ella", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const escritas = servicio(puente);
    await escritas.abrir(nota, etiquetas);
    // Llega después, como en un libro recién descargado de Drive: vale para la siguiente vez.
    await guardarLibro({
      libroId, titulo: "Libro", autor: "", nombreArchivo: "libro.epub", tamano: 1,
      anadidoEn: "2026-12-22T00:00:00.000Z", schemaVersion: 1, portada: new Blob(["portada"], { type: "image/jpeg" }),
    }, new Blob(["epub"]));
    await escritas.abrir(nota, etiquetas);
    vi.spyOn(almacen, "cargarLibro").mockRejectedValueOnce(new Error("sin base de datos"));
    expect(await escritas.abrir(nota, etiquetas)).toBe("lista");
    expect(await Promise.all(s.pedidas.map(p => p.portada?.text()))).toEqual([undefined, "portada", undefined]);
  });

  it("solo pide las imágenes que cambiaron y avisa solo si hubo cambios", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const { cuadernoId } = await crearEscrita(nota);
    const alCambiar = vi.fn();
    const escritas = servicio(puente, alCambiar);
    await escritas.abrir(nota, etiquetas);
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[cuadernoId] = [pagina("p1"), pagina("p2"), pagina("p3", "1", false)];
    await escritas.refrescar();
    await escritas.refrescar();
    expect(s.imagenes).toEqual(["p1", "p2"]);
    expect(alCambiar).toHaveBeenCalledTimes(1);
    s.cuadernos[0].marca = "b";
    s.paginas[cuadernoId][1] = pagina("p2", "2");
    await escritas.refrescar();
    expect(s.imagenes).toEqual(["p1", "p2", "p2"]);
  });

  it("si Las notas está ocupada reintenta, y mientras tanto conserva la copia anterior", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const { cuadernoId } = await crearEscrita(nota);
    const escritas = servicio(puente);
    await escritas.abrir(nota, etiquetas);
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[cuadernoId] = [pagina("p1")];
    await escritas.refrescar();
    const antes = await (await cargarHoja("p1"))!.text();

    s.cuadernos[0].marca = "b";
    s.paginas[cuadernoId] = [pagina("p1", "2")];
    s.fallan.set("p1", new Ocupada());
    await escritas.refrescar(); // se rinde tras varios intentos
    expect(escritas.paginas(nota)).toMatchObject([{ paginaId: "p1", marca: "1" }]);
    expect(await (await cargarHoja("p1"))!.text()).toBe(antes);

    s.fallan.clear();
    await escritas.refrescar(); // la vez siguiente lo vuelve a intentar sin que nada más cambie
    expect(escritas.paginas(nota)).toMatchObject([{ marca: "2" }]);
    expect(await (await cargarHoja("p1"))!.text()).not.toBe(antes);
  });

  it("si está ocupada al pedir la lista o las páginas, también vuelve a preguntar", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const { cuadernoId } = await crearEscrita(nota);
    const escritas = servicio(puente);
    await escritas.abrir(nota, etiquetas);
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[cuadernoId] = [pagina("p1")];
    const { cuadernos, paginas } = puente;
    let veces = 0;
    puente.cuadernos = async () => { if (!veces++) throw new Ocupada(); return cuadernos(); };
    puente.paginas = async id => { if (veces++ < 3) throw new Ocupada(); return paginas(id); };
    await escritas.refrescar();
    expect(escritas.conTinta(nota)).toBe(true);
  });

  it("lo que deja de aparecer no se borra; lo explica", async () => {
    const { s, puente } = simulada();
    const nota = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const { cuadernoId } = await crearEscrita(nota);
    const escritas = servicio(puente);
    await escritas.abrir(nota, etiquetas);
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[cuadernoId] = [pagina("p1"), pagina("p2")];
    await escritas.refrescar();
    s.cuadernos[0].marca = "b";
    s.paginas[cuadernoId] = [pagina("p2")];
    await escritas.refrescar();
    expect(escritas.paginas(nota).map(p => p.paginaId)).toEqual(["p2", "p1"]);
    s.cuadernos = [];
    await escritas.refrescar();
    expect(escritas.conTinta(nota)).toBe(true);
    expect(escritas.aviso(nota)).toContain("última copia");
  });

  it("una hoja que no se deja leer no impide que lleguen las demás", async () => {
    const { s, puente } = simulada();
    const notas = [1, 2].map(() => crearSubrayado({ ...datos, ancla, color: "#abcdef" }));
    const ids = await Promise.all(notas.map(async n => (await crearEscrita(n)).cuadernoId));
    const escritas = servicio(puente);
    for (const n of notas) await escritas.abrir(n, etiquetas);
    s.cuadernos = ids.map(cuadernoId => ({ cuadernoId, estado: "activa", marca: "a" }));
    puente.paginas = async id => { if (id === ids[0]) throw new Error("rota"); return [pagina("p2")]; };
    await escritas.refrescar();
    expect(notas.map(n => escritas.conTinta(n))).toEqual([false, true]);
  });

  it("tras reinstalar MI lector, las hojas vuelven a unirse a sus notas", async () => {
    const { s, puente } = simulada();
    const pasaje = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    const capitulo = crearNotaCapitulo({ ...datos, ancla, capitulo: "I" });
    await guardarNota(pasaje); // llegaron de Drive; el índice de hojas, no
    await guardarNota(capitulo);
    for (const nota of [pasaje, capitulo]) {
      const { cuadernoId } = await crearEscrita(nota);
      s.cuadernos.push({ cuadernoId, estado: "activa", marca: "a" });
      s.paginas[cuadernoId] = [pagina("p-" + nota.tipo)];
    }
    s.cuadernos.push({ cuadernoId: "milector-pasaje-de-otra-vida", estado: "activa", marca: "a" });
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(escritas.conTinta(pasaje)).toBe(true);
    expect(escritas.conTinta(capitulo)).toBe(true);
    expect(await listarEscritas()).toHaveLength(2);
  });

  it("el cuaderno a mano solo entra en el cuaderno del libro cuando tiene tinta, y vuelve si se borró", async () => {
    const { s, puente } = simulada();
    const id = idNotaGeneral(libroId);
    const escritas = servicio(puente);
    await escritas.abrir(crearEntradaCuaderno({ ...datos, id }), etiquetas);
    const { cuadernoId } = s.pedidas[0];
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "0" }];
    s.paginas[cuadernoId] = [pagina("p1", "0", false)];
    await escritas.refrescar();
    expect(await cargarNota(id)).toBeUndefined();

    s.cuadernos[0].marca = "1";
    s.paginas[cuadernoId] = [pagina("p1")];
    await escritas.refrescar();
    expect(await cargarNota(id)).toMatchObject({ tipo: "nota_libro", contenido: "", borrado: false });
    // Una versión anterior en el PC la vería en blanco y podría borrarla.
    await quitarNota(id);
    s.cuadernos[0].marca = "2";
    await escritas.refrescar();
    expect(await cargarNota(id)).toMatchObject({ borrado: false });
  });
});

describe("escribir a mano en un cuaderno", () => {
  const pasaje = crearSubrayado({ ...datos, id: "p", ancla, color: "#abcdef" });
  const lugar = { pasaje, cuaderno: "libro" as const };
  const zona = { izquierda: 0.1, arriba: 0.2, ancho: 0.5, alto: 0.05 };
  async function preparar() {
    await guardarNota(pasaje);
    const entrada = await anotarEnCuaderno(lugar, "", "tablet");
    const { s, puente } = simulada();
    const cuadernoId = "milector-general-" + libroId;
    s.funciones = ["enlaces"];
    s.cuadernos = [{ cuadernoId, estado: "activa", marca: "a" }];
    // Las notas aún no cuenta la hoja como escrita: solo tiene el enlace.
    s.paginas[cuadernoId] = [pagina("p1"), pagina("p2", "1", false)];
    s.enlaces = [{ paginaId: "p2", enlaceId: entrada.id, ...zona }];
    return { s, puente, entrada, cuadernoId };
  }

  it("pide la hoja del cuaderno con el enlace de la entrada", async () => {
    const { s, puente, entrada, cuadernoId } = await preparar();
    await servicio(puente).abrir(entrada, { ...etiquetas, enlaceTexto: "texto" });
    expect(s.pedidas[0]).toMatchObject({ tipo: "general", cuadernoId, enlaceId: entrada.id, enlaceTexto: "texto" });
    await servicio(puente).abrir(pasaje, etiquetas);
    expect(s.pedidas[1]).toMatchObject({ tipo: "pasaje" });
    expect(s.pedidas[1]).not.toHaveProperty("enlaceId");
  });

  it("una entrada con solo su enlace en la hoja no está vacía, y se ve su página", async () => {
    const { s, puente, entrada } = await preparar();
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(escritas.conTinta(entrada)).toBe(true);
    expect(escritas.paginas(entrada)).toMatchObject([{ paginaId: "p2", enlaces: [{ enlaceId: entrada.id, ...zona }] }]);
    expect(s.imagenes).toEqual(["p1", "p2"]);
    expect(escritas.conTinta({ ...entrada, id: "otra" })).toBe(false);
  });

  it("envía la cita entera si Las notas la admite, y si no la corta donde siempre", async () => {
    const { s, puente, entrada } = await preparar();
    const enviada = async (letras: number, ...funciones: string[]) => {
      s.funciones = funciones;
      const escritas = servicio(puente);
      await escritas.comprobar(true);
      await escritas.abrir(entrada, { ...etiquetas, enlaceTexto: "a".repeat(letras) });
      return s.pedidas[s.pedidas.length - 1].enlaceTexto!;
    };
    for (const n of [1, 300]) expect(await enviada(n, "enlaces")).toBe("a".repeat(n));
    expect(await enviada(301, "enlaces")).toBe("a".repeat(299) + "…");
    for (const n of [1, 300, 301, 2000]) expect(await enviada(n, "enlaces", "cita-completa")).toBe("a".repeat(n));
    expect(await enviada(2001, "enlaces", "cita-completa")).toBe("a".repeat(1999) + "…");
  });

  it("la cita de una nota suelta va entera hasta 1000 letras, y nunca vacía", async () => {
    const { s, puente } = await preparar();
    const enviada = async (cita?: string) => {
      await servicio(puente).abrir(pasaje, { ...etiquetas, cita });
      return s.pedidas[s.pedidas.length - 1].cita;
    };
    for (const n of [1, 301, 1000]) expect(await enviada("a".repeat(n))).toBe("a".repeat(n));
    expect(await enviada("a".repeat(1001))).toBe("a".repeat(999) + "…");
    expect(await enviada("  ")).toBeUndefined();
    expect(await enviada()).toBeUndefined();
  });

  it("envía la letra del libro solo con un enlace, y solo si Las notas la sabe usar", async () => {
    const { s, puente, entrada } = await preparar();
    const escritas = servicio(puente);
    const enviada = async (nota: typeof entrada, enlaceLetra: string, ...funciones: string[]) => {
      s.funciones = funciones;
      await escritas.comprobar(true);
      await escritas.abrir(nota, { ...etiquetas, enlaceTexto: "texto", enlaceLetra });
      return s.pedidas[s.pedidas.length - 1];
    };
    expect(await enviada(entrada, "literata", "enlaces", "cita-completa")).not.toHaveProperty("enlaceLetra");
    expect(await enviada(entrada, "literata", "enlaces", "letra-cita")).toMatchObject({ enlaceId: entrada.id, enlaceLetra: "literata" });
    // La que se esté usando en cada momento, también sin cerrar MI lector.
    expect(await enviada(entrada, "caslon", "enlaces", "letra-cita")).toMatchObject({ enlaceLetra: "caslon" });
    const suelta = await enviada(pasaje, "literata", "enlaces", "letra-cita");
    for (const dato of ["enlaceId", "enlaceTexto", "enlaceLetra"]) expect(suelta).not.toHaveProperty(dato);
  });

  describe("la forma de los enlaces", () => {
    const formas = (escritas: Escritas, entrada: Parameters<Escritas["de"]>[0]) =>
      escritas.de(entrada)!.paginas.flatMap(p => p.enlaces ?? []).map(l => l.forma);
    /** Lo que se guardó con una versión de Las notas que aún no tenía cuadritos. */
    async function sinForma() {
      const todo = await preparar();
      todo.s.enlaces[0].forma = undefined;
      await servicio(todo.puente).refrescar();
      const paginas = vi.spyOn(todo.puente, "paginas");
      return { ...todo, paginas };
    }

    it("se guarda, y la que falte o no se conozca es una cita", async () => {
      const { s, puente, entrada } = await preparar();
      s.funciones = ["enlaces", "enlace-cuadro"];
      s.enlaces = ["cuadro", "cita", undefined, "nube"].map((forma, i) =>
        ({ paginaId: "p2", enlaceId: i ? "otra-" + i : entrada.id, ...zona, arriba: 0.2 + i / 10, forma }));
      const escritas = servicio(puente);
      await escritas.refrescar();
      expect(formas(escritas, entrada)).toEqual(["cuadro", "cita", "cita", "cita"]);
    });

    it("al anunciarse, lo ya guardado se relee una sola vez aunque su marca no cambie", async () => {
      const { s, puente, entrada, paginas } = await sinForma();
      const imagenes = s.imagenes.length;
      const escritas = servicio(puente);
      await escritas.refrescar();
      expect(paginas).not.toHaveBeenCalled(); // Las notas todavía no la dice
      expect(formas(escritas, entrada)).toEqual([undefined]);

      s.funciones = ["enlaces", "enlace-cuadro"];
      s.enlaces[0].forma = "cuadro";
      await escritas.refrescar();
      expect(formas(escritas, entrada)).toEqual(["cuadro"]);
      expect(escritas.tramos(entrada)[0].cuadro).toMatchObject({ y: zona.arriba });
      await escritas.refrescar();
      await servicio(puente).refrescar(); // ni al abrir la app otra vez
      expect(paginas).toHaveBeenCalledTimes(1);
      expect(s.imagenes).toHaveLength(imagenes); // las imágenes no cambiaron
    });

    it("una página que Las notas ya no muestra no provoca relecturas sin fin", async () => {
      const { s, puente, entrada, cuadernoId, paginas } = await sinForma();
      s.funciones = ["enlaces", "enlace-cuadro"];
      s.paginas[cuadernoId] = [pagina("p1")]; // «p2», la del enlace, ya no está
      s.enlaces = [];
      const escritas = servicio(puente);
      await escritas.refrescar();
      await escritas.refrescar();
      expect(paginas).toHaveBeenCalledTimes(1);
      expect(escritas.conTinta(entrada)).toBe(true); // y se conserva, porque puede ser la única copia
      expect(formas(escritas, entrada)).toEqual(["cita"]);
    });

    it("si la relectura falla, se intenta en la siguiente vuelta", async () => {
      const { s, puente, entrada } = await sinForma();
      s.funciones = ["enlaces", "enlace-cuadro"];
      s.enlaces[0].forma = "cuadro";
      s.fallan.set("enlaces", new Error("no se pudo"));
      const escritas = servicio(puente);
      await escritas.refrescar();
      expect(formas(escritas, entrada)).toEqual([undefined]);
      s.fallan.clear();
      await escritas.refrescar();
      expect(formas(escritas, entrada)).toEqual(["cuadro"]);
    });
  });

  it("de la hoja compartida, cada nota enseña solo su parte", async () => {
    const { s, puente, entrada, cuadernoId } = await preparar();
    s.paginas[cuadernoId] = [pagina("p1"), pagina("p2"), pagina("p3")];
    s.enlaces.push({ paginaId: "p2", enlaceId: "otra", ...zona, arriba: 0.6 });
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(escritas.tramos(entrada)).toEqual([{ paginaId: "p2", marca: "1", desde: 0.25, hasta: 0.6, parcial: true }]);
    expect(escritas.tramos({ ...entrada, id: "otra" }).map(t => t.paginaId)).toEqual(["p2", "p3"]);
    // El cuaderno del libro se queda con lo escrito antes de la primera etiqueta.
    const general = (await cargarNota(idNotaGeneral(libroId)))!;
    expect(escritas.tramos(general).map(t => [t.paginaId, t.hasta])).toEqual([["p1", 1], ["p2", 0.2]]);
    expect(escritas.paginas(general)).toHaveLength(3); // la hoja completa se sigue viendo en su cuaderno
  });

  it("la hoja de un pasaje es entera suya, aunque tenga pegada una etiqueta", async () => {
    const { s, puente, entrada } = await preparar();
    const suya = await crearEscrita(pasaje);
    s.cuadernos = [{ cuadernoId: suya.cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[suya.cuadernoId] = [pagina("suelta")];
    s.enlaces = [{ paginaId: "suelta", enlaceId: entrada.id, ...zona }];
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(escritas.tramos(pasaje)).toEqual([{ paginaId: "suelta", marca: "1", desde: 0, hasta: 1, parcial: false }]);
  });

  it("sin la función, avisa antes de crear nada; al actualizar Las notas se nota sin reiniciar", async () => {
    const { s, puente } = await preparar();
    s.funciones = [];
    const escritas = servicio(puente);
    expect(await escritas.comprobar(true)).toBe("sin-enlaces");
    expect(await escritas.comprobar()).toBe("lista"); // la nota suelta funciona igual
    s.funciones = ["enlaces"];
    expect(await escritas.comprobar(true)).toBe("lista");
  });

  it("si Las notas vuelve a una versión sin enlaces, se nota sin reiniciar", async () => {
    const { s, puente } = await preparar();
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(await escritas.comprobar(true)).toBe("lista");
    s.funciones = [];
    expect(await escritas.comprobar(true)).toBe("sin-enlaces");
  });

  it("si sigue ocupada vale lo último que se supo, y nunca se pide actualizar", async () => {
    const { s, puente } = await preparar();
    const leerCuadernos = puente.cuadernos;
    puente.cuadernos = async () => { throw new Ocupada(); };
    expect(await servicio(puente).comprobar(true)).toBe("ocupada");
    puente.cuadernos = leerCuadernos;
    await servicio(puente).refrescar(); // en esta sesión llegó a mostrar un enlace
    puente.cuadernos = async () => { throw new Ocupada(); };
    const otraSesion = servicio(puente);
    await otraSesion.preparadas();
    expect(await otraSesion.comprobar(true)).toBe("lista");
    expect(s.pedidas).toEqual([]);
  });

  it("una etiqueta copiada en la hoja de un pasaje también se puede tocar, sin quedarse con la entrada", async () => {
    const { s, puente, entrada } = await preparar();
    const suya = await crearEscrita(pasaje);
    s.cuadernos = [{ cuadernoId: suya.cuadernoId, estado: "activa", marca: "a" }];
    s.paginas[suya.cuadernoId] = [pagina("suelta")];
    s.enlaces = [{ paginaId: "suelta", enlaceId: entrada.id, ...zona }];
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(escritas.paginas(pasaje)[0].enlaces).toEqual([{ enlaceId: entrada.id, ...zona }]);
    expect(escritas.conTinta(entrada)).toBe(false);
  });

  it("ocupada, vuelve a preguntar; si los enlaces fallan, las imágenes llegan igual y se reintenta", async () => {
    const { s, puente, entrada } = await preparar();
    const cuadernos = puente.cuadernos;
    puente.cuadernos = vi.fn(cuadernos).mockRejectedValueOnce(new Ocupada());
    expect(await servicio(puente).comprobar(true)).toBe("lista");

    s.fallan.set("enlaces", new Error("no se pudo"));
    const escritas = servicio(puente);
    await escritas.refrescar();
    expect(s.imagenes).toEqual(["p1"]);
    expect(escritas.conTinta(entrada)).toBe(false);
    s.fallan.clear();
    await escritas.refrescar(); // la marca del cuaderno no cambió, pero faltaba algo
    expect(escritas.conTinta(entrada)).toBe(true);
  });

  it("recién vuelto de escribir cuenta con que haya tinta, aunque aún no haya llegado", async () => {
    const { puente, entrada } = await preparar();
    const escritas = servicio(puente);
    expect(escritas.puedeTenerTinta(entrada)).toBe(false);
    await escritas.abrir(entrada, { ...etiquetas, enlaceTexto: "texto" });
    expect(escritas.conTinta(entrada)).toBe(false);
    expect(escritas.puedeTenerTinta(entrada)).toBe(true);
  });
});

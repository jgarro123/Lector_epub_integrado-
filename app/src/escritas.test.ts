// @vitest-environment node
// El servicio de las hojas a mano, con Las notas simulada y la base de datos de mentira.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as almacen from "./almacen";
import { cargarHoja, cargarNota, guardarLibro, guardarNota, listarEscritas } from "./almacen";
import { crearEscrita, idNotaGeneral } from "./core/escritas";
import { crearEntradaCuaderno, crearNotaCapitulo, crearSubrayado } from "./core/notas";
import { Escritas } from "./escritas";
import { Ocupada, type CuadernoLeido, type LasNotas, type PaginaLeida, type Peticion } from "./las-notas";
import { quitarNota } from "./notas";

const libroId = "ab".repeat(32);
const datos = { libroId, dispositivoId: "tablet" };
const ancla = { cfi: "epubcfi(/6/4)", fraccion: 0, cita: "texto", prefijo: "", sufijo: "" };
const etiquetas = { libro: "Libro", nombre: "Nota" };

function simulada() {
  const s = {
    cuadernos: [] as CuadernoLeido[], paginas: {} as Record<string, PaginaLeida[]>,
    pedidas: [] as Peticion[], imagenes: [] as string[], fallan: new Map<string, Error>(),
  };
  const puente: LasNotas = {
    comprobar: async () => "lista",
    abrir: async p => { s.pedidas.push(p); return "lista"; },
    recogerVuelta: async () => undefined,
    cuadernos: async () => s.cuadernos,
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

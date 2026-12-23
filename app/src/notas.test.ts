// @vitest-environment node
// Pruebas del servicio de notas contra la base de datos simulada.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { anotarCapitulo, anotarEnCuaderno, anotarMargen, cambiarNota, mudarNota, cuadernoDe, marcarPagina, notasDe, nuevaEntrada, paletaDe, quitarNota, recuperarNota, subrayar } from "./notas";
import { cambiarNotasDeLibro, cargarNota, guardarNota, listarNotasDeLibro } from "./almacen";
import { rangoPendientes } from "./cola-sync";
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
  it("el marcador es único por posición y libro, incluso si coinciden una nota y un subrayado", async () => {
    const posicion = ancla(0.15);
    const crear = () => marcarPagina("L", posicion, "Inicio", "tablet");
    const capitulo = await anotarCapitulo("L", posicion, "Inicio", "tablet");
    const marca = await subrayar("L", posicion, "#e0a93a", "fondo", "tablet");
    const [a, b] = await Promise.all([crear(), crear()]);
    expect(a.id).toBe(b.id);
    expect((await marcarPagina("B", posicion, "Inicio", "tablet")).id).not.toBe(a.id);
    await cambiarNota(a.id, { contenido: "Vuelvo aquí" });
    expect(await crear()).toMatchObject({ id: a.id, contenido: "Vuelvo aquí", version: 2, creadoEn: a.creadoEn });
    expect(await notasDe("L")).toHaveLength(3);
    expect(await cuadernoDe("L")).toEqual([]);
    await quitarNota(a.id);
    expect(await cargarNota(a.id)).toMatchObject({ borrado: true, version: 3 });
    expect((await notasDe("L")).map(n => n.id).sort()).toEqual([capitulo.id, marca.id].sort());
    expect((await crear()).id).not.toBe(a.id);
  });

  it("solo crea una nota por libro y CFI aun con dos peticiones simultáneas", async () => {
    const crear = () => anotarCapitulo("L", ancla(0.1), "Inicio", "tablet");
    const [a, b] = await Promise.all([crear(), crear()]);
    expect(a.id).toBe(b.id);
    await cambiarNota(a.id, { contenido: "En el puerto" });
    expect(await anotarCapitulo("L", { ...ancla(0.1), fraccion: 0.2 }, "Inicio", "pc"))
      .toMatchObject({ id: a.id, contenido: "En el puerto" });
    expect((await anotarCapitulo("L", ancla(0.7), "Inicio", "pc")).id).not.toBe(a.id);
    expect((await anotarCapitulo("B", ancla(0.1), "Inicio", "pc")).id).not.toBe(a.id);
    await quitarNota(a.id);
    expect((await crear()).id).not.toBe(a.id);
    expect(await notasDe("L")).toHaveLength(2);
  });

  it("conserva el margen al quitar un subrayado del mismo pasaje y separa el cuaderno", async () => {
    const margen = await anotarMargen("L", ancla(0.2), "pc");
    const marca = await subrayar("L", ancla(0.2), "#abcdef", "fondo", "pc");
    const entrada = await nuevaEntrada("L", "pc");
    expect(await notasDe("L")).toHaveLength(2);
    await quitarNota(marca.id);
    expect(await notasDe("L")).toEqual([margen]);
    expect(await cuadernoDe("L")).toEqual([entrada]);
    await quitarNota(entrada.id);
    expect(await cuadernoDe("L")).toEqual([]);
  });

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

  it("quitar devuelve lo borrado solo la primera vez, y recuperar parte de la versión guardada", async () => {
    const nota = await subrayar("L", ancla(0.4), "#123456", "ondulado", "pc");
    await cambiarNota(nota.id, { contenido: "No perder" });
    const borrada = await quitarNota(nota.id);
    expect(borrada).toMatchObject({ contenido: "No perder", borrado: true, version: 3 });
    expect(await quitarNota(nota.id)).toBeUndefined();
    // Mientras se veía el aviso llegó del otro dispositivo una versión posterior, también borrada.
    await guardarNota({ ...borrada!, version: 7 });
    const vuelta = await recuperarNota(nota.id);
    expect(vuelta).toMatchObject({
      id: nota.id, creadoEn: nota.creadoEn, contenido: "No perder", color: "#123456", estilo: "ondulado",
      borrado: false, version: 8,
    });
    expect(await notasDe("L")).toEqual([vuelta]);
    expect(await recuperarNota(nota.id)).toEqual(vuelta); // ya está viva: no sube la versión
    await expect(recuperarNota("no-existe")).rejects.toThrow(/ya no existe/);
  });
});

describe("cuadernos con enlaces", () => {
  const capitulo = { cfi: "inicio", etiqueta: "Capítulo 1" };
  const pendientes = () => new Promise<string[]>(listo => {
    const bd = indexedDB.open("mi-lector");
    bd.onsuccess = () => {
      const claves = bd.result.transaction("datos").objectStore("datos").getAllKeys(rangoPendientes());
      claves.onsuccess = () => { bd.result.close(); listo(claves.result as string[]); };
    };
  });

  it("dos toques seguidos crean una sola entrada, que queda pendiente de sincronizar", async () => {
    const pasaje = await subrayar("L", ancla(0.3), "#e0a93a", "fondo", "tablet");
    const lugar = { pasaje, cuaderno: "capitulo" as const, capitulo };
    const [a, b] = await Promise.all([anotarEnCuaderno(lugar, "", "tablet"), anotarEnCuaderno(lugar, "", "tablet")]);
    expect(a.id).toBe(b.id);
    expect(await cuadernoDe("L")).toEqual([]); // la del capítulo no sale en el cuaderno del libro
    expect(await pendientes()).toContain("pendiente:notas:" + a.id);
    expect((await anotarEnCuaderno({ pasaje, cuaderno: "libro" }, "Idea", "tablet")).id).not.toBe(a.id);
    expect(await cuadernoDe("L")).toHaveLength(1);
  });

  it("muda el texto de una vez: si falla, sigue donde estaba", async () => {
    const pasaje = await subrayar("L", ancla(0.3), "#e0a93a", "fondo", "tablet");
    await cambiarNota(pasaje.id, { contenido: "Mi idea" });
    const antes = await listarNotasDeLibro("L");
    await expect(cambiarNotasDeLibro("L", notas => [
      { ...notas[0], contenido: "" },
      { ...notas[0], id: "rota", contenido: (() => {}) as unknown as string }, // no se puede guardar
    ])).rejects.toThrow();
    expect(await listarNotasDeLibro("L")).toEqual(antes);

    await mudarNota({ pasaje, capitulo, de: "suelta", a: "capitulo" }, () => false, "tablet");
    const vivas = (await listarNotasDeLibro("L")).filter(n => n.contenido);
    expect(vivas).toMatchObject([{ tipo: "nota_libro", contenido: "Mi idea", capituloCfi: "inicio", enlaces: [pasaje.id] }]);
  });

  it("explica por qué falla en vez de dar un error de la base de datos", async () => {
    const pasaje = await subrayar("L", ancla(0.3), "#e0a93a", "fondo", "tablet");
    await expect(anotarEnCuaderno({ pasaje, cuaderno: "capitulo" }, "Idea", "tablet")).rejects.toThrow("No se encontró el capítulo");
    expect(await listarNotasDeLibro("L")).toHaveLength(1);
  });
});

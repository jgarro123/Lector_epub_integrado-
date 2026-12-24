// @vitest-environment node
// Las hojas a mano entre dos dispositivos: cada uno con su base de datos y un Drive en memoria.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cargarHojaRecibida, guardarEscrita, listarRecibidos } from "./almacen";
import { crearEscrita, type Escrita, type PaginaEscrita } from "./core/escritas";
import { prepararEntrada } from "./core/cuadernos";
import { crearSubrayado } from "./core/notas";
import { rutas } from "./core/rutas";
import type { ArchivoDrive } from "./drive";
import { Escritas } from "./escritas";
import type { LasNotas, Peticion } from "./las-notas";
import { hayEscritasPorSubir, sincronizarEscritas } from "./sincronizar-escritas";

const libroId = "ab".repeat(32);
const ancla = { cfi: "epubcfi(/6/4)", fraccion: 0, cita: "texto", prefijo: "", sufijo: "" };
const nota = crearSubrayado({ libroId, dispositivoId: "tablet", id: "n1", ancla, color: "#abcdef" });
const pagina = (paginaId: string, marca: string, estado: PaginaEscrita["estado"] = "activa"): PaginaEscrita =>
  ({ paginaId, marca, escrita: true, estado });

function nube() {
  const archivos = new Map<string, ArchivoDrive & { contenido: unknown }>();
  const pasos: string[] = [];
  let n = 0;
  const poner = (id: string, name: string, contenido: unknown) => {
    const f = { id, name, modifiedTime: String(++n), contenido };
    archivos.set(id, f);
    return f;
  };
  const drive = {
    async leerJson<T>(id: string) { pasos.push("leer"); return structuredClone(archivos.get(id)!.contenido) as T; },
    async crearJson(name: string, datos: unknown) { pasos.push("indice"); return poner("f" + n, name, datos); },
    async actualizarJson(id: string, datos: unknown) { pasos.push("indice"); return poner(id, archivos.get(id)!.name, datos); },
    crearImagen: vi.fn(async (name: string, imagen: Blob) => { pasos.push("imagen"); return poner("f" + n, name, imagen); }),
    descargarImagen: vi.fn(async (id: string) => { pasos.push("bajar"); return archivos.get(id)!.contenido as Blob; }),
    borrar: vi.fn(async (id: string) => { archivos.delete(id); }),
  };
  const nombres = () => [...archivos.values()].map(f => f.name).sort();
  return { drive, archivos, pasos, nombres, poner };
}

let bases: Record<string, IDBFactory>;
const en = (dispositivo: string) => vi.stubGlobal("indexedDB", bases[dispositivo] ??= new IDBFactory());
const servicio = async (puente?: LasNotas) => {
  const s = new Escritas(Promise.resolve("x"), puente);
  await s.preparadas();
  return s;
};
let reloj = 0;
const ciclo = (nube_: ReturnType<typeof nube>, dispositivo: string) => {
  en(dispositivo);
  return sincronizarEscritas(nube_.drive, [...nube_.archivos.values()], dispositivo, new Date(Date.UTC(2026, 11, 22, 0, ++reloj)));
};
/** Lo que deja en la tablet una lectura de Las notas. */
async function copiada(paginas: PaginaEscrita[], cambios: Partial<Escrita> = {}, dispositivo = "tablet") {
  en(dispositivo);
  await guardarEscrita({ ...await crearEscrita(nota), vista: true, marca: "m", paginas, ...cambios },
    new Map(paginas.filter(p => p.marca).map(p => [p.paginaId, new Blob([p.paginaId + p.marca])])));
}
const texto = async (s: Escritas, id: string) => (await s.imagen(id))?.text();

beforeEach(() => {
  bases = {};
  reloj = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("hojas a mano por Drive", () => {
  it("lo escrito en la tablet se ve en el PC, también sin internet, y la imagen sube antes que el índice", async () => {
    const n = nube();
    await copiada([pagina("p1", "a"), pagina("p2", "a")]);
    expect(await hayEscritasPorSubir()).toBe(true);
    expect(await ciclo(n, "tablet")).toEqual({ cambio: false, avisos: [] });
    expect(n.pasos).toEqual(["imagen", "imagen", "indice"]);
    expect(await hayEscritasPorSubir()).toBe(false);

    expect((await ciclo(n, "pc")).cambio).toBe(true);
    const pc = await servicio();
    expect(pc.conTinta(nota)).toBe(true);
    expect(pc.paginas(nota).map(p => p.paginaId)).toEqual(["p1", "p2"]);
    expect(await texto(pc, "p1")).toBe("p1a");
    // El PC no publica nada: no tiene Las notas.
    expect(await hayEscritasPorSubir()).toBe(false);
    expect(n.nombres().filter(x => x.includes("pc"))).toEqual([]);
  });

  it("sin cambios no vuelve a subir ni a bajar nada", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    n.pasos.length = 0;
    await ciclo(n, "tablet");
    expect(await ciclo(n, "pc")).toEqual({ cambio: false, avisos: [] });
    expect(n.pasos).toEqual([]);
  });

  it("al seguir escribiendo llega la imagen nueva y solo se retira la que reemplazó", async () => {
    const n = nube();
    await copiada([pagina("p1", "a"), pagina("p2", "a")]);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    n.poner("ajena", rutas.hojaEscrita("otra", "p1", "z"), new Blob());
    await copiada([pagina("p1", "b"), pagina("p2", "a")]);
    await ciclo(n, "tablet");
    expect(n.nombres()).toEqual([rutas.escritas("tablet"), rutas.hojaEscrita("otra", "p1", "z"),
      rutas.hojaEscrita("tablet", "p1", "b"), rutas.hojaEscrita("tablet", "p2", "a")].sort());
    expect((await ciclo(n, "pc")).cambio).toBe(true);
    expect(await texto(await servicio(), "p1")).toBe("p1b");
  });

  it("si una imagen no sube, se sigue anunciando la anterior y se reintenta", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    await ciclo(n, "tablet");
    await copiada([pagina("p1", "b"), pagina("p2", "b")]);
    n.drive.crearImagen.mockRejectedValueOnce(new Error("500")).mockRejectedValueOnce(new Error("500"));
    expect((await ciclo(n, "tablet")).avisos).toEqual(["No se pudieron subir 2 hojas a mano. Se reintentará."]);
    expect(n.drive.borrar).not.toHaveBeenCalled();
    expect(await hayEscritasPorSubir()).toBe(true);
    await ciclo(n, "pc");
    // De la página nueva se sabe que existe, aunque todavía no se pueda ver.
    expect((await servicio()).paginas(nota).map(p => p.marca)).toEqual(["a", ""]);

    expect((await ciclo(n, "tablet")).avisos).toEqual([]);
    await ciclo(n, "pc");
    expect((await servicio()).paginas(nota).map(p => p.marca)).toEqual(["b", "b"]);
  });

  it("sin conexión no anuncia nada a medias", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    n.drive.crearImagen.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(ciclo(n, "tablet")).rejects.toBeInstanceOf(TypeError);
    expect(n.nombres()).toEqual([]);
    expect(await hayEscritasPorSubir()).toBe(true);
  });

  it("si falla una descarga se conserva la imagen que ya se veía", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    await copiada([pagina("p1", "b")]);
    await ciclo(n, "tablet");
    n.drive.descargarImagen.mockRejectedValueOnce(new Error("500"));
    expect((await ciclo(n, "pc")).avisos).toEqual(["No se pudo descargar una hoja a mano. Se reintentará."]);
    const pc = await servicio();
    expect(pc.paginas(nota).map(p => p.marca)).toEqual(["a"]);
    expect(await texto(pc, "p1")).toBe("p1a");
    await ciclo(n, "pc");
    expect(await texto(pc, "p1")).toBe("p1b");
  });

  it("un índice dañado, más nuevo o que ya no está no borra lo que se tenía", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    const { id, name, contenido } = [...n.archivos.values()].find(f => f.name === rutas.escritas("tablet"))!;
    n.poner(id, name, { ...contenido as object, registros: [{ cuadernoId: "x" }] });
    expect((await ciclo(n, "pc")).avisos[0]).toContain("No se pudieron leer");
    n.poner(id, name, { schemaVersion: 2 });
    expect((await ciclo(n, "pc")).avisos[0]).toContain("versión más nueva");
    n.archivos.delete(id);
    expect((await ciclo(n, "pc")).avisos).toEqual([]);
    expect(await listarRecibidos()).toHaveLength(1);
    expect((await servicio()).conTinta(nota)).toBe(true);
    // La tablet nota que falta su índice y lo vuelve a crear.
    await ciclo(n, "tablet");
    expect(n.nombres()).toContain(rutas.escritas("tablet"));
  });

  it("al reinstalar MI lector en la tablet no se repiten páginas ni reaparecen las borradas", async () => {
    const n = nube();
    await copiada([pagina("p1", "a"), pagina("p2", "a")]);
    await ciclo(n, "tablet");
    await copiada([pagina("p1", "b"), pagina("p2", "a", "papelera"), pagina("p3", "a")], {}, "nueva");
    await ciclo(n, "nueva");
    expect((await servicio()).paginas(nota).map(p => p.paginaId)).toEqual(["p1", "p3"]);
    await ciclo(n, "pc");
    const pc = await servicio();
    expect(pc.paginas(nota).map(p => p.paginaId)).toEqual(["p1", "p3"]);
    expect(await texto(pc, "p1")).toBe("p1b");
    // Cada instalación retira solo lo suyo.
    expect(n.nombres()).toContain(rutas.hojaEscrita("tablet", "p1", "a"));
  });

  it("si otro dispositivo ya la tenía, Las notas lo sabe antes de crear una en blanco", async () => {
    const n = nube();
    await copiada([pagina("p1", "a")]);
    await ciclo(n, "tablet");
    await ciclo(n, "segunda");
    const pedidas: Peticion[] = [];
    const segunda = await servicio({ abrir: async p => { pedidas.push(p); return "lista"; } } as LasNotas);
    await segunda.abrir(nota, { libro: "Libro", nombre: "Nota" });
    expect(pedidas[0].yaVista).toBe(true);
    // Abrirla sin escribir no publica una hoja vacía.
    expect(await hayEscritasPorSubir()).toBe(false);
  });

  it("una hoja en la papelera se sigue viendo y se explica", async () => {
    const n = nube();
    await copiada([pagina("p1", "a", "papelera")], { estado: "papelera" });
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    const pc = await servicio();
    expect(pc.paginas(nota)).toHaveLength(1);
    expect(pc.aviso(nota)).toBe("Esta hoja está en la papelera de Las notas.");
    expect(await cargarHojaRecibida("p1")).toBeInstanceOf(Blob);
  });
});

describe("los enlaces de una hoja por Drive", () => {
  const zona = { izquierda: 0.1, arriba: 0.2, ancho: 0.5, alto: 0.05 };

  it("llegan al otro dispositivo con su página, y un enlace nuevo vuelve a publicar el índice", async () => {
    const n = nube();
    const entrada = prepararEntrada([nota], { pasaje: nota, cuaderno: "libro" }, "", { dispositivoId: "tablet" });
    const { paginas: _ninguna, ...general } = await crearEscrita(entrada);
    const con = (marca: string, ...ids: string[]) =>
      copiada([{ ...pagina("p1", marca), enlaces: ids.map(enlaceId => ({ enlaceId, ...zona })) }], general);
    await con("a", entrada.id);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    const pc = await servicio();
    expect(pc.conTinta(entrada)).toBe(true);
    expect(pc.paginas(entrada)).toMatchObject([{ paginaId: "p1", marca: "a", enlaces: [{ enlaceId: entrada.id, ...zona }] }]);

    await con("b", entrada.id, "otra");
    expect(await hayEscritasPorSubir()).toBe(true);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    expect((await servicio()).paginas(entrada)[0].enlaces).toHaveLength(2);
  });

  it("también la forma: al conocerse se publica, sin volver a subir la imagen", async () => {
    const n = nube();
    const entrada = prepararEntrada([nota], { pasaje: nota, cuaderno: "libro" }, "", { dispositivoId: "tablet" });
    const { paginas: _ninguna, ...general } = await crearEscrita(entrada);
    const con = (forma?: "cuadro") => copiada([{ ...pagina("p1", "a"), enlaces: [{ enlaceId: entrada.id, ...zona, ...(forma && { forma }) }] }], general);
    await con(); // como lo dejó la versión anterior
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    expect((await servicio()).tramos(entrada)[0].cuadro).toBeUndefined();
    const subidas = n.drive.crearImagen.mock.calls.length;

    await con("cuadro");
    expect(await hayEscritasPorSubir()).toBe(true);
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    expect((await servicio()).tramos(entrada)).toMatchObject([{ paginaId: "p1", marca: "a", cuadro: { y: 0.2 } }]);
    expect(n.drive.crearImagen).toHaveBeenCalledTimes(subidas);
  });

  it("si la imagen nueva no sube, se siguen anunciando los enlaces de la anterior", async () => {
    const n = nube();
    const { paginas: _ninguna, ...general } = await crearEscrita(prepararEntrada([nota], { pasaje: nota, cuaderno: "libro" }, "", { dispositivoId: "tablet" }));
    await copiada([{ ...pagina("p1", "a"), enlaces: [{ enlaceId: "uno", ...zona }] }], general);
    await ciclo(n, "tablet");
    await copiada([{ ...pagina("p1", "b"), enlaces: [{ enlaceId: "uno", ...zona, arriba: 0.9 }] }], general);
    n.drive.crearImagen.mockRejectedValueOnce(new Error("sin espacio"));
    await ciclo(n, "tablet");
    await ciclo(n, "pc");
    expect((await listarRecibidos())[0].indice.registros[0].paginas[0]).toMatchObject({ marca: "a", enlaces: [{ arriba: 0.2 }] });
  });
});

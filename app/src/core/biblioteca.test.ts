// Encontrar libros y saber cómo va cada uno. Sin pantalla ni base de datos.
import { describe, expect, it } from "vitest";
import {
  autoresDe, diaDeTermino, filtrarLibros, filtroDe, ordenarBiblioteca, ordenarLibros, resumirExperiencia,
} from "./biblioteca";
import type { DiaDeLectura, Libro, Progreso } from "./modelo";
import { borrarNota, crearEntradaCuaderno, crearMarcador, crearSubrayado, type Nota } from "./notas";

const libro = (libroId: string, titulo: string, autor: string, anadidoEn: string, mas: Partial<Libro> = {}): Libro => ({
  libroId, titulo, autor, anadidoEn: anadidoEn + "T10:00:00.000Z", nombreArchivo: libroId + ".epub", tamano: 1, schemaVersion: 1, ...mas,
});
const avance = (libroId: string, leidoEn: string, porcentaje = 40): Progreso => ({
  libroId, cfi: "c", porcentaje, capitulo: "III", leidoEn: leidoEn + "T17:00:00.000Z", dispositivoId: "tablet",
});
const dia = (dia: string, mas: Partial<DiaDeLectura> = {}): DiaDeLectura => ({
  libroId: "soledad", dia, dispositivoId: "tablet", desdeFraccion: 0, hastaFraccion: 0.4, minutos: 10.4,
  actualizadoEn: dia + "T17:00:00.000Z", ...mas,
});

const soledad = libro("soledad", "Cien años de soledad", "Gabriel García Márquez", "2026-01-01");
const buenos = libro("buenos", "Buenos presagios", "Terry Pratchett, Neil Gaiman", "2026-03-01",
  { datos: { autores: ["Terry Pratchett", "Neil Gaiman"] } });
const arbol = libro("arbol", "Árbol sin firma", "", "2026-02-01");
const rayuela = libro("rayuela", "Rayuela", "Julio Cortázar", "2026-01-15", { terminadoEn: "2026-05-01", marcaEn: "2026-05-01T10:00:00.000Z" });
const estante = ordenarBiblioteca([soledad, buenos, arbol, rayuela],
  [avance("soledad", "2026-06-01"), avance("rayuela", "2026-05-01")], new Set(["soledad", "rayuela"]));
const ids = (libros: { libro: Libro }[]) => libros.map(x => x.libro.libroId);

describe("Buscar, filtrar y ordenar", () => {
  it("«garcia» encuentra a García Márquez, sin fijarse en tildes ni mayúsculas", () => {
    expect(ids(filtrarLibros(estante, { texto: "garcia" }))).toEqual(["soledad"]);
    expect(ids(filtrarLibros(estante, { texto: "  ARBOL " }))).toEqual(["arbol"]);
  });

  it("busca palabras sueltas en el título y el autor a la vez", () => {
    expect(ids(filtrarLibros(estante, { texto: "soledad garcía" }))).toEqual(["soledad"]);
    expect(filtrarLibros(estante, { texto: "soledad cortázar" })).toEqual([]);
    expect(filtrarLibros(estante, { texto: " " })).toHaveLength(4);
  });

  it("cada orden pone primero lo que promete", () => {
    expect(ids(ordenarLibros(estante, "lectura"))).toEqual(["soledad", "rayuela", "buenos", "arbol"]);
    expect(ids(ordenarLibros(estante, "titulo"))).toEqual(["arbol", "buenos", "soledad", "rayuela"]);
    expect(ids(ordenarLibros(estante, "anadido"))).toEqual(["buenos", "arbol", "rayuela", "soledad"]);
    // Sin autor, al final.
    expect(ids(ordenarLibros(estante, "autor"))).toEqual(["soledad", "rayuela", "buenos", "arbol"]);
  });

  it("cada libro está en un solo filtro, también si tiene días de lectura pero no avance", () => {
    const [sinAvance] = ordenarBiblioteca([soledad], [], new Set(["soledad"]));
    expect(filtroDe(sinAvance)).toBe("leyendo");
    const [sinDias] = ordenarBiblioteca([soledad], [avance("soledad", "2026-06-01")]);
    expect(filtroDe(sinDias)).toBe("leyendo");
    expect(ids(filtrarLibros(estante, { filtro: "leyendo" }))).toEqual(["soledad"]);
    expect(ids(filtrarLibros(estante, { filtro: "sin-empezar" }))).toEqual(["buenos", "arbol"]);
    expect(ids(filtrarLibros(estante, { filtro: "terminados" }))).toEqual(["rayuela"]);
  });

  it("el filtro se combina con la búsqueda y conserva el orden", () => {
    const porTitulo = ordenarLibros(estante, "titulo");
    expect(ids(filtrarLibros(porTitulo, { filtro: "sin-empezar", texto: "r" }))).toEqual(["arbol", "buenos"]);
    expect(filtrarLibros(porTitulo, { filtro: "terminados", texto: "garcia" })).toEqual([]);
  });

  it("filtra por cada uno de los autores de un libro", () => {
    expect(ids(filtrarLibros(estante, { autor: "Neil Gaiman" }))).toEqual(["buenos"]);
    expect(ids(filtrarLibros(estante, { autor: "Julio Cortázar" }))).toEqual(["rayuela"]);
    expect(autoresDe(soledad)).toEqual(["Gabriel García Márquez"]);
    expect(autoresDe(arbol)).toEqual([]);
  });
});

describe("Tu experiencia con un libro", () => {
  const ahora = new Date("2026-06-10T12:00:00");
  const datos = { libroId: "soledad", dispositivoId: "tablet", ahora: new Date("2026-05-01T10:00:00Z") };
  const ancla = { cfi: "c", fraccion: 0.2, cita: "cita", prefijo: "", sufijo: "" };
  const solo = crearSubrayado({ ...datos, id: "a", ancla, color: "#112233" });
  const notas: Nota[] = [
    solo,
    { ...solo, id: "b", contenido: "Una idea" },
    crearMarcador({ ...datos, id: "c", ancla, capitulo: "I" }),
    { ...crearEntradaCuaderno({ ...datos, id: "d" }), contenido: "Del cuaderno" },
    borrarNota({ ...solo, id: "e", contenido: "Borrada" }),
    { ...solo, id: "f", libroId: "otro" },
    { ...solo, id: "g", autor: "claude", contenido: "De Claude" },
  ];

  it("cuadra con los días, las notas y el avance guardados", () => {
    const e = resumirExperiencia({
      libro: soledad, progreso: avance("soledad", "2026-06-01"), notas,
      lecturas: [dia("2026-06-01"), dia("2026-05-20", { dispositivoId: "pc" }), dia("2026-06-01", { dispositivoId: "pc" }),
        dia("2026-01-01", { libroId: "otro" })],
    }, ahora);
    expect(e).toMatchObject({
      estado: "leyendo", porcentaje: 40, capitulo: "III", empezadoEl: "2026-05-20", ultimoDia: "2026-06-01",
      dias: 2, minutos: 31, subrayados: 2, notas: 2, marcadores: 1,
    });
    expect([...e.dispositivos].sort()).toEqual(["pc", "tablet"]);
  });

  it("lo escrito a mano también cuenta como nota", () => {
    const e = resumirExperiencia({ libro: soledad, notas: [solo], lecturas: [] }, ahora, () => true);
    expect(e.notas).toBe(1);
  });

  it("pasa a «dejado» tras más de tres meses sin leer, y terminado manda sobre todo", () => {
    const estado = (ultimo: string | undefined, mas: Partial<Libro> = {}) => resumirExperiencia({
      libro: { ...soledad, ...mas }, notas: [], lecturas: ultimo ? [dia(ultimo)] : [],
    }, ahora).estado;
    expect(estado(undefined)).toBe("sin-empezar");
    expect(estado("2026-03-10")).toBe("leyendo");
    expect(estado("2026-03-09")).toBe("dejado");
    expect(estado("2025-01-01", { terminadoEn: "2025-01-01" })).toBe("terminado");
    expect(estado("2026-06-01", { terminadoEn: null })).toBe("leyendo");
  });

  it("se terminó el día en que se llegó al final, aunque se confirme después", () => {
    const final = dia("2026-05-20", { hastaFraccion: 0.99 });
    expect(diaDeTermino([dia("2026-05-01"), final, dia("2026-06-01")], ahora)).toBe("2026-05-20");
    // Sin constancia del final, el último día leído; y si no se leyó aquí, hoy.
    expect(diaDeTermino([dia("2026-05-01"), { ...final, tramoDesconocido: true }], ahora)).toBe("2026-05-20");
    expect(diaDeTermino([dia("2026-05-01")], ahora)).toBe("2026-05-01");
    expect(diaDeTermino([], ahora)).toBe("2026-06-10");
  });
});

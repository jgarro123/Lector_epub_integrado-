// Pruebas del núcleo: identidad de los libros, rutas del Drive y orden de la biblioteca.
import { describe, expect, it } from "vitest";
import { calcularLibroId } from "./huella";
import { rutas } from "./rutas";
import { nombresDeAutores, ordenarBiblioteca, textoEpub } from "./biblioteca";
import { SCHEMA_VERSION, type Libro, type Progreso } from "./modelo";

describe("calcularLibroId", () => {
  it("da la huella SHA-256 conocida de un texto", async () => {
    // Valor de referencia de SHA-256("abc") según el estándar (FIPS 180-2).
    const id = await calcularLibroId(new TextEncoder().encode("abc").buffer as ArrayBuffer);
    expect(id).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("el mismo contenido da el mismo id aunque el archivo se llame distinto", async () => {
    const a = new File(["mismo libro"], "novela.epub");
    const b = new File(["mismo libro"], "copia (1).epub");
    expect(await calcularLibroId(a)).toBe(await calcularLibroId(b));
  });

  it("un byte distinto da otro id", async () => {
    expect(await calcularLibroId(new Blob(["libro A"]))).not.toBe(await calcularLibroId(new Blob(["libro B"])));
  });
});

describe("rutas del Drive", () => {
  it("cada dispositivo tiene sus propios archivos y Claude escribe como uno más", () => {
    expect(rutas.notas("L1", "tablet-1")).toBe("notas/L1/tablet-1.json");
    expect(rutas.notas("L1", "claude")).toBe("notas/L1/claude.json");
    expect(rutas.progreso("pc-1")).toBe("progreso/pc-1.json");
  });
});

const libro = (libroId: string, anadidoEn: string): Libro => ({
  libroId,
  titulo: libroId,
  autor: "",
  nombreArchivo: `${libroId}.epub`,
  tamano: 1,
  anadidoEn,
  schemaVersion: SCHEMA_VERSION,
});
const progreso = (libroId: string, leidoEn: string): Progreso => ({
  libroId,
  cfi: "epubcfi(/6/2)",
  porcentaje: 10,
  leidoEn,
  dispositivoId: "d",
});

describe("ordenarBiblioteca", () => {
  it("pone primero el último leído y usa la fecha de añadido para los nunca abiertos", () => {
    const orden = ordenarBiblioteca(
      [libro("viejo", "2026-01-01"), libro("leido", "2026-01-02"), libro("nuevo", "2026-12-01")],
      [progreso("leido", "2026-12-10")],
    );
    expect(orden.map((x) => x.libro.libroId)).toEqual(["leido", "nuevo", "viejo"]);
    expect(orden[0].progreso?.porcentaje).toBe(10);
    expect(orden[1].progreso).toBeUndefined();
  });
});

describe("metadatos del EPUB", () => {
  it("entiende textos simples y mapas por idioma", () => {
    expect(textoEpub(" Cien años de soledad ")).toBe("Cien años de soledad");
    expect(textoEpub({ es: "Rayuela" })).toBe("Rayuela");
    expect(textoEpub(undefined)).toBe("");
  });

  it("junta varios autores, vengan como texto o como persona", () => {
    expect(nombresDeAutores([{ name: "Jorge Luis Borges" }, { name: { es: "Adolfo Bioy Casares" } }])).toBe(
      "Jorge Luis Borges, Adolfo Bioy Casares",
    );
    expect(nombresDeAutores("Clarice Lispector")).toBe("Clarice Lispector");
    expect(nombresDeAutores(undefined)).toBe("");
  });
});

// Los datos que un EPUB trae de sí mismo, con libros de mentira en la forma en que los da foliate.
import { describe, expect, it } from "vitest";
import { anoDe, datosDelEpub, isbnDe, textoDeHtml } from "./datos-epub";

const pagina = (texto: string) => ({
  createDocument: async () => new DOMParser().parseFromString(`<body><p>${texto}</p></body>`, "text/html"),
});

describe("datosDelEpub", () => {
  it("recoge lo que trae el libro, venga suelto o en listas", async () => {
    const datos = await datosDelEpub({
      metadata: {
        author: [{ name: "Inés Ávila" }, "Tomás Ruiz"], publisher: "Editorial", published: "2015-03-02",
        description: "<p>Uno.</p><p>Dos.</p>", subject: ["Mar", { name: { es: "Cuentos" } }, "Mar"],
        identifier: "uuid:abc", altIdentifier: ["uuid:abc", "urn:isbn:978-0-00-000000-2"],
      },
      toc: [{ label: "Parte I", subitems: [{ label: "1" }, { label: "2" }] }, { label: "Epílogo" }],
      pageList: [{ label: "iv" }, { label: "1" }, { label: "212" }, { label: "" }],
    });
    expect(datos).toEqual({
      autores: ["Inés Ávila", "Tomás Ruiz"], editorial: "Editorial", publicado: "2015", sinopsis: "Uno.\nDos.",
      temas: ["Mar", "Cuentos"], isbn: "9780000000002", capitulos: 3, paginas: { cuantas: 212, reales: true },
    });
  });

  it("sin lista de páginas las estima por el texto, sin las secciones aparte ni las dañadas", async () => {
    const datos = await datosDelEpub({
      sections: [pagina("a".repeat(3600)), { ...pagina("b".repeat(9000)), linear: "no" },
        { createDocument: async () => { throw new Error("dañada"); } }, pagina("c ".repeat(900) + "\n\n   ")],
    });
    expect(datos).toEqual({ paginas: { cuantas: 3, reales: false } });
  });

  it("un libro mal etiquetado da una ficha vacía, no un error", async () => {
    expect(await datosDelEpub({})).toEqual({});
    expect(await datosDelEpub({ metadata: { identifier: " mi-libro " }, toc: null, pageList: null })).toEqual({ identificador: "mi-libro" });
  });
});

describe("piezas", () => {
  it.each([["1967", "1967"], ["1967-05-30T00:00:00Z", "1967"], ["mayo de 1605", "1605"], ["0101-01-01T00:00:00+00:00", undefined],
    ["", undefined], [undefined, undefined]])("el año de %s es %s", (fecha, ano) => {
    expect(anoDe(fecha)).toBe(ano);
  });

  it("reconoce un ISBN y no confunde otros números con él", () => {
    expect(isbnDe(["9788437604947"])).toBe("9788437604947");
    expect(isbnDe([undefined, { scheme: "ISBN", value: "84-376-0494-x" }])).toBe("843760494X");
    expect(isbnDe(["1234567890", "urn:uuid:97812345-6789-0123-4567-890123456789"])).toBeUndefined();
  });

  it("deja la sinopsis en texto, un párrafo por línea y sin nada que se pueda ejecutar", () => {
    expect(textoDeHtml("Una línea\ncortada.\n\nOtro párrafo &amp; más")).toBe("Una línea cortada.\nOtro párrafo & más");
    expect(textoDeHtml("<div>Hola<br/>mundo</div><script>malo()</script>")).toBe("Hola\nmundo");
  });
});

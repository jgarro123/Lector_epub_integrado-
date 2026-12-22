import { describe, expect, it } from "vitest";
import { esLlamada, leerNotaAlPie } from "./nota-al-pie";

function documento(html: string) {
  const doc = document.implementation.createHTMLDocument("");
  doc.body.innerHTML = html;
  return doc;
}
const enlace = (html: string) => documento(html).querySelector("a")!;

function libro(html: string) {
  return {
    sections: [{ createDocument: async () => documento(html) }],
    resolveHref: (href: string) => ({ index: 0, anchor: (doc: Document) => doc.getElementById(href.slice(1)) }),
  };
}

describe("llamadas de nota", () => {
  it.each([
    '<a role="doc-noteref" href="#n">nota</a>', '<a epub:type="noteref" href="#n">1</a>', '<a href="#n">[12]</a>',
    '<sup><a href="#n">3</a></sup>', '<a href="#n"><sup>3</sup></a>', '<a href="#n">*</a>',
  ])("reconoce %s", html => expect(esLlamada(enlace(html))).toBe(true));

  it.each([
    '<a href="#n">véase el capítulo tercero</a>', '<sup><a role="doc-backlink" href="#n">1</a></sup>', '<a href="#n">1984</a>',
  ])("deja como salto %s", html => expect(esLlamada(enlace(html))).toBe(false));
});

describe("texto de la nota", () => {
  const llamada = enlace('<a href="#n1">[1]</a>');

  it("toma el párrafo aunque el destino sea solo el número", async () => {
    const nota = await leerNotaAlPie(libro('<p><a id="n1" href="#x">1.</a> Un <em>molino</em> real.</p><p>Otra</p>'), llamada, "#n1");
    expect(nota?.textContent?.trim()).toBe("Un molino real.");
    expect(nota?.querySelector("em")?.textContent).toBe("molino");
  });

  it("no copia código, imágenes, enlaces ni atributos del EPUB", async () => {
    const nota = await leerNotaAlPie(libro(
      '<aside id="n1"><p onclick="x()" style="color:red">Hola<script>x()</script><img src="x"> <a href="http://x">sitio</a></p></aside>'), llamada, "#n1");
    const caja = document.createElement("div");
    caja.append(nota!);
    expect(caja.innerHTML).toBe("<p>Hola sitio</p>");
  });

  it("una sección completa, un destino inexistente o un enlace a un archivo se abren como salto", async () => {
    expect(await leerNotaAlPie(libro(`<section id="n1">${"larga ".repeat(500)}</section>`), llamada, "#n1")).toBeNull();
    expect(await leerNotaAlPie(libro("<p>nada</p>"), llamada, "#n1")).toBeNull();
    expect(await leerNotaAlPie({ sections: [], resolveHref: () => null }, llamada, "#n1")).toBeNull();
  });
});

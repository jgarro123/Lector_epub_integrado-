// Pruebas de la página a tu medida (panel «Aa»): catálogo de letras, preferencias y CSS.
import { describe, expect, it } from "vitest";
import { buscarFuente, CATALOGO, cssFuentes, FUENTE_PREDETERMINADA, pilaCss } from "./catalogo-fuentes";
import {
  atributosPaginador,
  cssPagina,
  grosorEfectivo,
  guardarPagina,
  leerPagina,
  letraEnUso,
  normalizar,
  predeterminada,
  TAMANO,
  tipoDeDispositivo,
} from "./tipografia";

describe("catálogo de letras", () => {
  it("trae las once letras elegidas, sin ids repetidos", () => {
    expect(CATALOGO).toHaveLength(11);
    expect(new Set(CATALOGO.map((f) => f.id)).size).toBe(CATALOGO.length);
    expect(CATALOGO[0].id).toBe(FUENTE_PREDETERMINADA);
  });

  it.each(CATALOGO.map((f) => [f.nombre, f] as const))("%s trae redonda y cursiva, con archivo", (_n, f) => {
    expect(f.caras.some((c) => c.estilo === "normal")).toBe(true);
    expect(f.caras.some((c) => c.estilo === "italic")).toBe(true);
    for (const c of f.caras) expect(c.url).toMatch(/\.woff2/);
  });

  it("una letra desconocida cae en la predeterminada", () => {
    expect(buscarFuente("comic-sans").id).toBe(FUENTE_PREDETERMINADA);
  });

  it("declara las letras con nombre propio y dirección absoluta", () => {
    const css = cssFuentes([buscarFuente("literata")], "http://tauri.localhost/");
    expect(css).toContain('font-family: "Lectura Literata"');
    expect(css).toMatch(/src: url\("http:\/\/tauri\.localhost\/[^"]+"\)/);
    expect(css).toContain("font-style: italic");
  });

  it("la pila de respaldo respeta si la letra es con o sin serifa", () => {
    expect(pilaCss(buscarFuente("literata"))).toMatch(/serif$/);
    expect(pilaCss(buscarFuente("atkinson"))).toMatch(/sans-serif$/);
  });
});

describe("preferencias de la página", () => {
  it("parten de lo decidido: la tablet un poco más grande y aireada que el PC", () => {
    const tablet = predeterminada("tablet");
    const pc = predeterminada("pc");
    expect(tablet).toMatchObject({ fuente: "newsreader", tam: 20, interlineado: 1.6, margen: "medio", ancho: 65 });
    expect(pc).toMatchObject({ fuente: "newsreader", tam: 19, interlineado: 1.55, margen: "amplio", ancho: 70 });
    expect(tablet.alineacion).toBe("justificado");
    expect(tablet.guiones).toBe(true);
  });

  it("el dedo es tablet; el ratón, PC", () => {
    expect(tipoDeDispositivo(true)).toBe("tablet");
    expect(tipoDeDispositivo(false)).toBe("pc");
  });

  it("normalizar deja todo dentro de los límites y completa lo que falte", () => {
    const base = predeterminada("pc");
    const p = normalizar({ tam: 99, interlineado: 0.5, margen: "gigante", columnas: 3, fuente: "nada" }, base);
    expect(p.tam).toBe(TAMANO.maximo);
    expect(p.interlineado).toBeGreaterThanOrEqual(1.2);
    expect(p.margen).toBe(base.margen);
    expect(p.columnas).toBe(base.columnas);
    expect(p.fuente).toBe(FUENTE_PREDETERMINADA);
    expect(normalizar({ tam: 3 }, base).tam).toBe(TAMANO.minimo);
  });

  it("se guardan y se leen en el dispositivo, y toleran datos dañados", () => {
    const memoria = new Map<string, string>();
    const almacen = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v) };
    expect(leerPagina("tablet", almacen)).toEqual(predeterminada("tablet"));
    guardarPagina({ ...predeterminada("tablet"), fuente: "eb-garamond", tam: 24 }, almacen);
    expect(leerPagina("tablet", almacen)).toMatchObject({ fuente: "eb-garamond", tam: 24 });
    expect(letraEnUso(almacen)).toBe("eb-garamond");
    memoria.set("mi-lector.pagina", "{roto");
    expect(leerPagina("pc", almacen)).toEqual(predeterminada("pc"));
    expect(letraEnUso(almacen)).toBe(FUENTE_PREDETERMINADA);
  });
});

describe("cómo se aplica al libro", () => {
  const base = predeterminada("pc");

  it("pone la letra, el tamaño, el interlineado y la alineación", () => {
    const css = cssPagina({ ...base, fuente: "literata", tam: 22, interlineado: 1.75, alineacion: "bandera", guiones: false }, "claro");
    expect(css).toContain('"Lectura Literata"');
    expect(css).toContain("font-size: 22px");
    expect(css).toContain("line-height: 1.75");
    expect(css).toContain("text-align: left");
    expect(css).toContain("hyphens: manual");
  });

  it("párrafos con sangría o separados por espacio", () => {
    expect(cssPagina({ ...base, parrafos: "sangria" }, "claro")).toContain("text-indent: 1.5em");
    expect(cssPagina({ ...base, parrafos: "espacio" }, "claro")).toContain("text-indent: 0");
  });

  it("de noche adelgaza la letra, pero nunca por debajo de lo que trae", () => {
    expect(grosorEfectivo({ ...base, grosor: "normal" }, "claro")).toBe(400);
    expect(grosorEfectivo({ ...base, grosor: "normal" }, "oscuro")).toBe(370);
    expect(grosorEfectivo({ ...base, fuente: "eb-garamond", grosor: "fino" }, "oscuro")).toBe(400); // EB Garamond no baja de 400
    expect(grosorEfectivo({ ...base, fuente: "spectral", grosor: "firme" }, "claro")).toBe(400); // estática: solo 400 y 700
  });

  it("los márgenes, el ancho y las columnas van al paginador de foliate", () => {
    const a = atributosPaginador({ ...base, margen: "estrecho", tam: 20, ancho: 60, columnas: 2 });
    expect(a).toEqual({ margin: "20px", gap: "4%", "max-inline-size": "600px", "max-column-count": "2" });
  });

  it("en pantallas bajas, el margen de arriba y abajo se reduce", () => {
    expect(atributosPaginador({ ...base, margen: "amplio" }, true).margin).toBe("14px");
    expect(atributosPaginador({ ...base, margen: "amplio" }, false).margin).toBe("56px");
  });
});

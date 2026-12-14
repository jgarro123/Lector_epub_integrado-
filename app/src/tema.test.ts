// Pruebas del motor de temas: aritmética de color, derivación de tokens y contrastes garantizados.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asegurarContraste, contraste, escribirHex, leerHex, luminancia, mezclar } from "./tema-color";
import {
  aplicarTokens,
  buscarTema,
  derivarTokens,
  escucharTema,
  leerPreferencia,
  MINIMOS,
  ponerTema,
  resolverModo,
  TEMAS,
  type Modo,
} from "./tema";
import { estilosLibro, trazoLegible } from "./tema-libro";
import { signatura } from "./ficha";

describe("aritmética de color", () => {
  it("lee y escribe hexadecimales, también en forma corta", () => {
    expect(escribirHex(leerHex("#EBE2CC"))).toBe("#ebe2cc");
    expect(escribirHex(leerHex("#fff"))).toBe("#ffffff");
    expect(() => leerHex("rojo")).toThrow(/no válido/);
  });

  it("mezclar en los extremos devuelve cada color, y a medias queda entre los dos", () => {
    expect(mezclar("#b3392a", "#2f5f8f", 0)).toBe("#b3392a");
    expect(mezclar("#b3392a", "#2f5f8f", 1)).toBe("#2f5f8f");
    const gris = mezclar("#000000", "#ffffff", 0.5);
    expect(luminancia(gris)).toBeGreaterThan(luminancia("#000000"));
    expect(luminancia(gris)).toBeLessThan(luminancia("#ffffff"));
  });

  it("mide el contraste como las pautas WCAG", () => {
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contraste("#ffffff", "#000000")).toBeCloseTo(21, 1); // el orden no importa
    expect(contraste("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("asegurarContraste no toca un color que ya se lee bien", () => {
    expect(asegurarContraste("#262422", ["#ebe2cc"], 7)).toBe("#262422");
  });

  it("asegurarContraste oscurece sobre fondo claro y aclara sobre fondo oscuro", () => {
    const amarilloSobreCrema = asegurarContraste("#f2c94c", ["#ebe2cc"], 4.5);
    expect(contraste(amarilloSobreCrema, "#ebe2cc")).toBeGreaterThanOrEqual(4.5);
    expect(luminancia(amarilloSobreCrema)).toBeLessThan(luminancia("#f2c94c"));

    const azulSobreNoche = asegurarContraste("#2f5f8f", ["#1e1d1a"], 4.5);
    expect(contraste(azulSobreNoche, "#1e1d1a")).toBeGreaterThanOrEqual(4.5);
    expect(luminancia(azulSobreNoche)).toBeGreaterThan(luminancia("#2f5f8f"));
  });
});

describe("derivarTokens", () => {
  const casos = TEMAS.flatMap((t) => (["claro", "oscuro"] as Modo[]).map((m) => [t.nombre, m, t[m]] as const));

  it.each(casos)("%s en %s: todo el texto se lee con el contraste garantizado", (_n, modo, paleta) => {
    const t = derivarTokens(paleta, modo);
    for (const fondo of [t.papel, t.superficie, t.hundido]) {
      expect(contraste(t.tinta, fondo)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
      expect(contraste(t.tenue, fondo)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
      expect(contraste(t.claude, fondo)).toBeGreaterThanOrEqual(MINIMOS.trazo);
    }
    // El acento y el apoyo van como texto sobre el papel o sobre una ficha.
    for (const fondo of [t.papel, t.superficie]) {
      expect(contraste(t.acento, fondo)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
      expect(contraste(t.apoyo, fondo)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
    }
    expect(contraste(t.tinta, t.papel)).toBeGreaterThanOrEqual(MINIMOS.texto);
    expect(contraste(t["sobre-acento"], t.acento)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
  });

  it("conserva los nombres de variables anteriores como alias", () => {
    const t = derivarTokens(TEMAS[0].claro, "claro");
    expect(t.fondo).toBe(t.papel);
    expect(t.texto).toBe(t.tinta);
    for (const nombre of ["tenue", "borde", "acento", "aviso"]) expect(t[nombre]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("las superficies se oscurecen en claro y se aclaran en oscuro", () => {
    const claro = derivarTokens(TEMAS[0].claro, "claro");
    const oscuro = derivarTokens(TEMAS[0].oscuro, "oscuro");
    expect(luminancia(claro.superficie)).toBeLessThan(luminancia(claro.papel));
    expect(luminancia(oscuro.superficie)).toBeGreaterThan(luminancia(oscuro.papel));
  });

  it("arregla una paleta mal elegida en vez de dejarla ilegible", () => {
    // Acento amarillo pálido y tinta gris claro sobre papel blanco: ilegible tal cual.
    const t = derivarTokens({ papel: "#ffffff", tinta: "#aaaaaa", acento: "#ffe680", apoyo: "#cfe8ff" }, "claro");
    expect(contraste(t.tinta, t.papel)).toBeGreaterThanOrEqual(MINIMOS.texto);
    expect(contraste(t.acento, t.papel)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
    expect(contraste(t.apoyo, t.papel)).toBeGreaterThanOrEqual(MINIMOS.textoSecundario);
  });

  it("el trazo de Claude es neutro: no es ninguno de los colores de la paleta", () => {
    for (const tema of TEMAS) {
      const t = derivarTokens(tema.claro, "claro");
      expect([t.acento, t.apoyo]).not.toContain(t.claude);
    }
  });

  it("rechaza colores no válidos", () => {
    expect(() => derivarTokens({ ...TEMAS[0].claro, acento: "azulito" }, "claro")).toThrow();
  });
});

describe("preferencia y modo", () => {
  it("«sistema» sigue al dispositivo; claro y oscuro mandan sobre él", () => {
    expect(resolverModo("sistema", true)).toBe("oscuro");
    expect(resolverModo("sistema", false)).toBe("claro");
    expect(resolverModo("claro", true)).toBe("claro");
    expect(resolverModo("oscuro", false)).toBe("oscuro");
  });

  it("un tema desconocido cae en el predeterminado (Manila)", () => {
    expect(buscarTema("no-existe").id).toBe("manila");
    expect(buscarTema(undefined).id).toBe("manila");
  });

  it("lee la preferencia guardada y tolera datos dañados", () => {
    const con = (v: string | null) => ({ getItem: () => v });
    expect(leerPreferencia(con(null))).toEqual({ tema: "manila", modo: "sistema" });
    expect(leerPreferencia(con('{"tema":"papel-copia","modo":"oscuro"}'))).toEqual({ tema: "papel-copia", modo: "oscuro" });
    expect(leerPreferencia(con('{"tema":"x","modo":"rosa"}'))).toEqual({ tema: "manila", modo: "sistema" });
    expect(leerPreferencia(con("esto no es JSON"))).toEqual({ tema: "manila", modo: "sistema" });
  });
});

describe("aplicar el tema en la página", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("style");
    document.head.innerHTML = '<meta name="theme-color" content="#000000">';
  });

  it("escribe las variables CSS, el modo y el color de la barra de estado", () => {
    const tokens = derivarTokens(TEMAS[0].oscuro, "oscuro");
    aplicarTokens(document.documentElement, tokens, "oscuro");
    const html = document.documentElement;
    expect(html.style.getPropertyValue("--papel")).toBe(tokens.papel);
    expect(html.style.getPropertyValue("--fondo")).toBe(tokens.papel);
    expect(html.dataset.modo).toBe("oscuro");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe(tokens.papel);
  });

  it("ponerTema avisa a quien escucha (por ejemplo, para volver a teñir el libro)", () => {
    const oyente = vi.fn();
    const dejar = escucharTema(oyente);
    const aplicado = ponerTema({ tema: "manila", modo: "sistema" }, true);
    expect(aplicado.modo).toBe("oscuro");
    expect(oyente).toHaveBeenCalledWith(aplicado);
    dejar();
    ponerTema({ tema: "manila", modo: "claro" }, true);
    expect(oyente).toHaveBeenCalledTimes(1);
  });
});

describe("estilos del libro", () => {
  it("tiñe el libro con el papel y la tinta del tema, y adelgaza la letra de noche", () => {
    const claro = derivarTokens(TEMAS[0].claro, "claro");
    const css = estilosLibro(claro, "claro");
    expect(css).toContain(`background: ${claro.papel}`);
    expect(css).toContain(`color: ${claro.tinta}`);
    expect(css).toContain("Newsreader");
    expect(css).toContain("font-weight: 400");

    const oscuro = estilosLibro(derivarTokens(TEMAS[0].oscuro, "oscuro"), "oscuro");
    expect(oscuro).toContain("color-scheme: dark");
    expect(oscuro).toContain("font-weight: 370");
  });

  it("incluye las fuentes que se le pasen, porque el libro no ve las de la app", () => {
    expect(estilosLibro(derivarTokens(TEMAS[0].claro, "claro"), "claro", "@font-face{x}")).toMatch(/^@font-face\{x\}/);
  });
});

describe("trazo de las marcas de línea y ondulado", () => {
  const claro = derivarTokens(TEMAS[0].claro, "claro").papel;
  const oscuro = derivarTokens(TEMAS[0].oscuro, "oscuro").papel;

  it("un amarillo de resaltador se oscurece sobre papel claro hasta verse (≥ 3:1)", () => {
    const trazo = trazoLegible("#f2c94c", claro);
    expect(contraste(trazo, claro)).toBeGreaterThanOrEqual(3);
    expect(luminancia(trazo)).toBeLessThan(luminancia("#f2c94c"));
  });

  it("de noche, un color claro ya destaca y no se toca", () => {
    expect(trazoLegible("#f2c94c", oscuro)).toBe("#f2c94c");
  });
});

describe("signatura", () => {
  it("son los 8 primeros caracteres de la huella, en dos grupos", () => {
    expect(signatura("a3f9c21e" + "0".repeat(56))).toBe("a3f9·c21e");
    expect(signatura("A3F9C21E77")).toBe("a3f9·c21e");
  });

  it("queda vacía si la huella es demasiado corta", () => {
    expect(signatura("abc")).toBe("");
  });
});

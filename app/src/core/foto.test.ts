import { describe, expect, it } from "vitest";
import { contarPalabras, ordenarPalabras, palabraEn, textoFoto, tramoFoto, type PalabraFoto } from "./foto";

/** Un renglón simulado: cada letra mide 10 de ancho y 20 de alto. `caida` lo inclina, como en la curva. */
function renglon(texto: string, x: number, y: number, caida = 0): PalabraFoto[] {
  let en = x;
  return texto.split(" ").map(t => {
    const p = { texto: t, x: en, y: y + (en - x) * caida, ancho: t.length * 10, alto: 20 };
    en += p.ancho + 10;
    return p;
  });
}
const foto = (renglones: PalabraFoto[][]) => ordenarPalabras({ ancho: 1000, alto: 1000, renglones });
const todo = (p: ReturnType<typeof foto>) => textoFoto(p, [0, p.length - 1]);

describe("ordenar las palabras de una foto", () => {
  it("separa la página vecina, aunque el lector junte los renglones de las dos", () => {
    const p = foto([
      [...renglon("fin de otra", 0, 0), ...renglon("el molino estaba cerrado", 250, 0)],
      renglon("desde hacía años y nadie", 250, 30),
      renglon("página vecina", 0, 30),
      renglon("lo echaba de menos", 250, 60),
    ]);
    const derecha = p.filter(x => x.columna === 1).map(x => x.texto).join(" ");
    expect(derecha).toBe("el molino estaba cerrado desde hacía años y nadie lo echaba de menos");
    expect(p.filter(x => x.columna === 0).map(x => x.texto).join(" ")).toBe("fin de otra página vecina");
  });

  it("recompone un renglón partido y el orden de una página inclinada", () => {
    // Cada renglón cae más que la distancia entre dos: por la altura de su caja parecerían mezclados.
    const p = foto([
      renglon("tercero corto", 0, 60, 0.12),
      renglon("primero con bastantes palabras para cruzar la página", 0, 0, 0.12),
      renglon("mitad del segundo", 250, 60, 0.12),
      renglon("esta es la primera", 0, 30, 0.12),
    ]);
    expect(todo(p)).toBe("primero con bastantes palabras para cruzar la página esta es la primera mitad del segundo tercero corto");
  });

  it("une la palabra partida con guion y la toma entera al seleccionar una mitad", () => {
    const p = foto([renglon("sus primeras impre-", 0, 0), renglon("siones en aquel lugar", 0, 30)]);
    expect(todo(p)).toBe("sus primeras impresiones en aquel lugar");
    expect(textoFoto(p, tramoFoto(p, 0, 2))).toBe("sus primeras impresiones");
    expect(textoFoto(p, tramoFoto(p, 5, 3))).toBe("impresiones en aquel");
  });

  it("no confunde un guion de diálogo con una palabra partida", () => {
    const p = foto([renglon("Era tarde -dijo-", 0, 0), renglon("Vámonos ya", 0, 30)]);
    expect(todo(p)).toBe("Era tarde -dijo- Vámonos ya");
  });

  it("encuentra la palabra bajo el dedo sin salir de la columna", () => {
    const p = foto([[...renglon("vecina", 0, 0), ...renglon("uno dos tres", 250, 0)], renglon("cuatro cinco", 250, 30)]);
    const en = (x: number, y: number, c?: number) => p[palabraEn(p, x, y, c)].texto;
    expect(en(295, 12)).toBe("dos");
    expect(en(900, 44)).toBe("cinco");
    expect(en(20, 10)).toBe("vecina");
    expect(en(20, 10, 1)).toBe("uno");
  });

  it("una foto sin texto no tiene palabras", () => {
    expect(foto([])).toEqual([]);
    expect(foto([[{ texto: "—", x: 0, y: 0, ancho: 10, alto: 10 }]])).toEqual([]);
    expect(palabraEn([], 1, 1)).toBe(-1);
  });

  it("cuenta palabras y no signos", () => {
    expect(contarPalabras("— Sí , claro que 2 .")).toBe(4);
  });
});

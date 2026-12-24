import { describe, expect, it } from "vitest";
import { CORTES, recortarAlrededor, recortarHoja, zonaConTinta } from "./recorte";

type Color = [number, number, number];
const PAPEL: Color = [250, 247, 240], TINTA: Color = [30, 40, 90], RENGLON: Color = [170, 195, 225];

/** Una hoja de 100 × 140 con las manchas que se pidan: [x, y, ancho, alto, color]. */
type Mancha = [number, number, number, number, Color];
const hoja = (papel: Color, ...manchas: Mancha[]) => franja({ desde: 0, hasta: 140 }, papel, ...manchas);
/** Lo mismo, mirando solo unas filas. */
function franja(filas: { desde: number; hasta: number }, papel: Color, ...manchas: Mancha[]) {
  const pixeles = new Uint8ClampedArray(100 * 140 * 4);
  const pintar = (x: number, y: number, c: Color) => pixeles.set([...c, 255], (y * 100 + x) * 4);
  for (let y = 0; y < 140; y++) for (let x = 0; x < 100; x++) pintar(x, y, papel);
  for (const [x0, y0, ancho, alto, c] of manchas)
    for (let y = y0; y < y0 + alto; y++) for (let x = x0; x < x0 + ancho; x++) pintar(x, y, c);
  return zonaConTinta(pixeles, 100, 140, filas);
}

describe("encontrar la letra en la hoja", () => {
  it("rodea lo escrito y reconoce el papel claro", () => {
    expect(hoja(PAPEL, [20, 30, 40, 6, TINTA], [25, 50, 10, 4, TINTA]))
      .toEqual({ zona: { x: 20, y: 30, ancho: 40, alto: 24 }, claro: true, vacia: false });
  });

  it("los renglones y el margen impresos no cuentan como letra", () => {
    const renglones = [10, 30, 50, 70, 90, 110].map(y => [0, y, 100, 1, RENGLON] as [number, number, number, number, Color]);
    expect(hoja(PAPEL, ...renglones, [12, 0, 1, 140, [220, 90, 90]], [20, 41, 30, 5, TINTA]).zona)
      .toEqual({ x: 20, y: 41, ancho: 30, alto: 5 });
  });

  it("también en papel oscuro", () => {
    expect(hoja([25, 25, 28], [40, 60, 20, 5, [240, 240, 240]]))
      .toEqual({ zona: { x: 40, y: 60, ancho: 20, alto: 5 }, claro: false, vacia: false });
  });

  it("si no distingue nada, enseña la hoja entera", () => {
    expect(hoja(PAPEL).zona).toEqual({ x: 0, y: 0, ancho: 100, alto: 140 });
  });
});

describe("una hoja compartida por varias notas", () => {
  const dos: Mancha[] = [[20, 20, 40, 6, TINTA], [30, 90, 20, 5, TINTA]];

  it("solo ve lo escrito en la parte que se le pide", () => {
    expect(franja({ desde: 10, hasta: 60 }, PAPEL, ...dos).zona).toEqual({ x: 20, y: 20, ancho: 40, alto: 6 });
    expect(franja({ desde: 60, hasta: 140 }, PAPEL, ...dos).zona).toEqual({ x: 30, y: 90, ancho: 20, alto: 5 });
  });

  it("dice que una parte está en blanco, aunque tenga una raya de lado a lado", () => {
    expect(franja({ desde: 40, hasta: 80 }, PAPEL, ...dos, [0, 60, 100, 1, TINTA])).toMatchObject({ vacia: true });
  });

  it("una raya trazada a mano entre dos renglones no parte la nota", () => {
    expect(franja({ desde: 10, hasta: 140 }, PAPEL, ...dos, [25, 55, 45, 1, TINTA]).zona).toMatchObject({ y: 20, alto: 75 });
  });

  it("el recorte no se sale de su parte, ni con el aire de alrededor", () => {
    const partes = { desde: 30, hasta: 60 };
    const r = recortarHoja({ x: 10, y: 31, ancho: 50, alto: 28 }, 100, 140, CORTES.leer, partes);
    expect(r.y).toBe(30);
    expect(r.y + r.alto).toBeLessThanOrEqual(60);
  });

  // A la escala en que se analiza: 240 de ancho para una hoja de 1000 unidades. La raya va 20 unidades por
  // encima de la etiqueta (5 filas) y lo escrito suele terminar a 50 (12 filas).
  describe("junto a la etiqueta siguiente", () => {
    const etiqueta = 200, raya = 195;
    const pie = (ultimaFila: number, hasta = etiqueta) => {
      const r = recortarHoja({ x: 20, y: 100, ancho: 150, alto: ultimaFila - 100 + 1 }, 240, 340, CORTES.leer, { desde: 60, hasta });
      return { fin: r.y + r.alto, sigueAbajo: r.sigueAbajo };
    };

    it("la raya que la separa no asoma al pie de la nota anterior", () => {
      for (const ultima of [150, 180, 188, 190]) expect(pie(ultima).fin, String(ultima)).toBeLessThanOrEqual(raya);
    });

    it("no se come la letra, aunque se escriba hasta la propia etiqueta", () => {
      for (const ultima of [180, 190, 194, 197, 199]) {
        expect(pie(ultima).fin, String(ultima)).toBeGreaterThan(ultima);
        expect(pie(ultima).sigueAbajo).toBe(false);
      }
    });

    it("sin otra etiqueta debajo conserva su aire", () => {
      expect(pie(330, 340).fin).toBeCloseTo(338.2);
    });
  });
});

describe("alrededor de un cuadrito", () => {
  const cuadro = (x: number, y: number) => ({ x, y, ancho: 10, alto: 10 });
  const recortar = (x: number, y: number, partes = { desde: 0, hasta: 340 }, corte: keyof typeof CORTES = "ficha") =>
    recortarAlrededor(cuadro(x, y), 240, 340, CORTES[corte], partes);

  it("queda en el centro, con media página de ancho", () => {
    expect(recortar(115, 165)).toEqual({ x: 60, y: 119, ancho: 120, alto: 102, sigueAbajo: false });
  });

  it("cerca de un borde se corre sin salirse de la hoja ni encogerse", () => {
    expect(recortar(0, 0)).toMatchObject({ x: 0, y: 0, ancho: 120, alto: 102 });
    expect(recortar(230, 330)).toMatchObject({ x: 120, y: 238, ancho: 120, alto: 102 });
  });

  it("no pasa de la cita de arriba ni de la raya de la de abajo, y nunca parte el cuadrito", () => {
    const entre = (y: number) => recortar(115, y, { desde: 100, hasta: 180 });
    for (const y of [100, 130, 165, 170]) {
      const r = entre(y);
      expect(r.y, String(y)).toBeGreaterThanOrEqual(100);
      expect(r.y + r.alto, String(y)).toBeLessThanOrEqual(180);
      expect(r.y, String(y)).toBeLessThanOrEqual(y);
      expect(r.y + r.alto, String(y)).toBeGreaterThanOrEqual(y + 10);
    }
    const lejosDeLaRaya = entre(130);
    expect(lejosDeLaRaya.y + lejosDeLaRaya.alto).toBeLessThanOrEqual(175);
  });

  it("en «Leer» y desplegada enseña lo mismo que la ficha, no la nota entera", () => {
    for (const corte of ["leer", "hoja"] as const) expect(recortar(115, 165, undefined, corte)).toEqual(recortar(115, 165));
    expect(recortar(115, 165, undefined, "lista").alto).toBeCloseTo(50.4);
  });
});

describe("recortar la hoja", () => {
  const larga = { x: 10, y: 20, ancho: 80, alto: 100 };

  it("la ficha enseña el comienzo y sabe que la letra sigue", () => {
    const r = recortarHoja(larga, 100, 140, CORTES.ficha);
    expect(r).toMatchObject({ x: 7, y: 17, ancho: 86, sigueAbajo: true });
    expect(r.alto).toBeCloseTo(73.1);
  });

  it("una palabra suelta no se agranda sin medida ni se sale de la hoja", () => {
    const r = recortarHoja({ x: 90, y: 130, ancho: 8, alto: 6 }, 100, 140, CORTES.ficha);
    expect(r.ancho).toBe(50);
    expect(r.x + r.ancho).toBeLessThanOrEqual(100);
    expect(r.y + r.alto).toBeLessThanOrEqual(140);
    expect(r.sigueAbajo).toBe(false);
  });

  it("la hoja desplegada conserva todo el ancho y todo lo escrito", () => {
    const r = recortarHoja(larga, 100, 140, CORTES.hoja);
    expect(r).toMatchObject({ x: 0, ancho: 100, sigueAbajo: false });
    expect(r.y + r.alto).toBeGreaterThanOrEqual(120);
  });
});

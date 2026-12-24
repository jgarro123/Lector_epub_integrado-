import { describe, expect, it } from "vitest";
import { tramosDeEnlace } from "./core/tramos";
import { claveDeRecorte } from "./letra-a-mano";

describe("el nombre de lo ya recortado", () => {
  const enlace = (enlaceId: string, arriba: number, forma: "cita" | "cuadro") =>
    ({ enlaceId, izquierda: 0.1, arriba, ancho: 0.05, alto: 0.05, forma });
  const clave = (una: "cita" | "cuadro", dos: "cita" | "cuadro") => claveDeRecorte("n", "ficha", tramosDeEnlace(
    [{ paginaId: "p", marca: "m", estado: "activa", enlaces: [enlace("uno", 0.2, una), enlace("dos", 0.6, dos)] }], "uno"));

  it("cambia con la forma de su enlace y con la del vecino, aunque la imagen sea la misma", () => {
    const todas = [clave("cita", "cita"), clave("cuadro", "cita"), clave("cita", "cuadro"), clave("cuadro", "cuadro")];
    expect(new Set(todas).size).toBe(4);
    expect(clave("cita", "cita")).toBe(todas[0]);
  });

  it("distingue un cuadrito de una cita con la misma franja", () => {
    const tramo = { paginaId: "p", marca: "m", desde: 0.1, hasta: 0.6, parcial: true };
    const con = (x: number) => claveDeRecorte("n", "ficha", [{ ...tramo, cuadro: { x, y: 0.2, ancho: 0.05, alto: 0.05 } }]);
    expect(new Set([claveDeRecorte("n", "ficha", [tramo]), con(0.1), con(0.5)]).size).toBe(3);
  });
});

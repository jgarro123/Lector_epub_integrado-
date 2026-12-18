import { describe, expect, it } from "vitest";
import { estadoSello, posicionHojas, zonaDeToque } from "./navegacion";

describe("navegación", () => {
  it("divide en tercios e invierte solo los lados en un libro de derecha a izquierda", () => {
    const zonas = (rtl: boolean) => [0, 99, 100, 199, 200, 299].map(x => zonaDeToque(x, 300, rtl));
    expect(zonas(false)).toEqual(["anterior", "anterior", "centro", "centro", "siguiente", "siguiente"]);
    expect(zonas(true)).toEqual(["siguiente", "siguiente", "centro", "centro", "anterior", "anterior"]);
  });

  it("reserva el lateral para pantallas horizontales de al menos 900 px", () => {
    expect(posicionHojas(899, 390)).toBe("abajo");
    expect(posicionHojas(900, 899)).toBe("lateral");
    expect(posicionHojas(900, 900)).toBe("abajo");
    expect(posicionHojas(1024, 1366)).toBe("abajo");
  });

  it("el sello solo da por terminada una sincronización activa y sin avisos", () => {
    const bien = { activa: true, enCurso: false, sinConexion: false, revisar: false };
    expect(estadoSello(bien)).toBe("al-dia");
    expect(estadoSello({ ...bien, activa: false })).toBe("sin-conexion");
    expect(estadoSello({ ...bien, revisar: true })).toBe("revisar");
    expect(estadoSello({ ...bien, enCurso: true, revisar: true })).toBe("sincronizando");
    expect(estadoSello({ ...bien, sinConexion: true, enCurso: true })).toBe("sin-conexion");
  });
});

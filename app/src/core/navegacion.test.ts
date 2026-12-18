import { describe, expect, it } from "vitest";
import { estadoSello, posicionHojas, esToqueCentral } from "./navegacion";

describe("navegación", () => {
  it("solo el tercio central responde a un toque, sin importar la dirección del libro", () => {
    const puntos = [0, 99, 100, 199, 200, 299];
    expect(puntos.map(x => esToqueCentral(x, 300))).toEqual([false, false, true, true, false, false]);
    expect(esToqueCentral(0, 0)).toBe(false);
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

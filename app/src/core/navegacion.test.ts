import { describe, expect, it } from "vitest";
import { capituloEn, corrimiento, esToqueCentral, estadoSello, fraccionDeRegla, posicionHojas } from "./navegacion";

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

describe("regla del pie", () => {
  it("la fracción sigue al dedo y no se sale del libro", () => {
    expect(fraccionDeRegla(150, 100, 200)).toBe(0.25);
    expect(fraccionDeRegla(0, 100, 200)).toBe(0);
    expect(fraccionDeRegla(900, 100, 200)).toBe(1);
  });

  it("nombra el capítulo que contiene ese punto", () => {
    const capitulos = [{ etiqueta: "Uno", fraccion: 0.05 }, { etiqueta: "Dos", fraccion: 0.4 }];
    expect(capituloEn(capitulos, 0.39)).toBe("Uno");
    expect(capituloEn(capitulos, 0.4)).toBe("Dos");
    expect(capituloEn(capitulos, 0)).toBeUndefined();
  });
});

describe("la página se corre para que el panel no la tape", () => {
  it("lo justo para que quepa la columna", () => {
    expect(corrimiento({ izquierda: 260, derecha: 870 }, 640)).toBe(242);
    expect(corrimiento({ izquierda: 20, derecha: 500 }, 640)).toBe(0);
  });

  it("si no cabe, conserva el comienzo de las líneas", () => {
    expect(corrimiento({ izquierda: 60, derecha: 940 }, 500)).toBe(48);
  });
});

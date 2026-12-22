import { describe, expect, it } from "vitest";
import { textoDeBorrado } from "./aviso-deshacer";
import { crearEntradaCuaderno, crearMarcador, crearNotaCapitulo, crearNotaMargen, crearSubrayado } from "./core/notas";

const datos = { libroId: "L", dispositivoId: "pc" };
const ancla = { cfi: "c", fraccion: 0, cita: "texto", prefijo: "", sufijo: "" };

describe("textoDeBorrado", () => {
  it("dice qué se borró: un subrayado con texto cuenta como nota", () => {
    const subrayado = crearSubrayado({ ...datos, ancla, color: "#abcdef" });
    expect(textoDeBorrado(subrayado)).toBe("Subrayado borrado");
    expect(textoDeBorrado({ ...subrayado, contenido: "Idea" })).toBe("Nota borrada");
    expect(textoDeBorrado(crearNotaMargen({ ...datos, ancla }))).toBe("Nota borrada");
    expect(textoDeBorrado(crearNotaCapitulo({ ...datos, ancla, capitulo: "I" }))).toBe("Nota borrada");
    expect(textoDeBorrado(crearMarcador({ ...datos, ancla, capitulo: "I" }))).toBe("Marcador quitado");
    expect(textoDeBorrado(crearEntradaCuaderno(datos))).toBe("Entrada borrada");
  });

  it("si tenía algo escrito a mano, dice dónde sigue la hoja", () => {
    for (const nota of [crearSubrayado({ ...datos, ancla, color: "#abcdef" }), crearMarcador({ ...datos, ancla, capitulo: "I" })]) {
      expect(textoDeBorrado(nota, true)).toBe("Nota borrada. La hoja sigue en Las notas");
    }
  });
});

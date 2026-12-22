// @vitest-environment node
import { describe, expect, it } from "vitest";
import { prepararPortada } from "./las-notas";

const imagen = (bytes: Uint8Array<ArrayBuffer>, type = "image/jpeg") => new Blob([bytes], { type });

describe("la portada que se envía a Las notas", () => {
  it("conserva todos los bytes, también en una más grande que un trozo", async () => {
    const bytes = Uint8Array.from({ length: 50_001 }, (_, i) => i % 256);
    const texto = await prepararPortada(imagen(bytes));
    expect(Uint8Array.from(atob(texto!), c => c.charCodeAt(0))).toEqual(bytes);
  });

  it("no envía nada sin portada, vacía, enorme o de un formato que Android no abre", async () => {
    expect(await prepararPortada(undefined)).toBeUndefined();
    expect(await prepararPortada(imagen(new Uint8Array(0)))).toBeUndefined();
    expect(await prepararPortada(imagen(new Uint8Array(1024 * 1024 + 1)))).toBeUndefined();
    expect(await prepararPortada(imagen(new Uint8Array(10), "image/svg+xml"))).toBeUndefined();
  });
});

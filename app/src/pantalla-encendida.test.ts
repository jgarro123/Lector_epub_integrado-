import { beforeEach, describe, expect, it, vi } from "vitest";
import { PantallaEncendida } from "./pantalla-encendida";

beforeEach(() => localStorage.clear());
const calma = () => new Promise(r => setTimeout(r, 5));

describe("la pantalla mientras se lee", () => {
  it("está encendida solo con un libro delante", async () => {
    const mantener = vi.fn(async (_: boolean) => {});
    const pantalla = new PantallaEncendida(mantener);
    pantalla.alLeer(false);
    pantalla.alLeer(true);
    pantalla.alLeer(false);
    await calma();
    expect(mantener.mock.calls.flat()).toEqual([false, true, false]);
  });

  it("se puede apagar mientras se lee y se recuerda", async () => {
    const mantener = vi.fn(async (_: boolean) => {});
    const pantalla = new PantallaEncendida(mantener);
    pantalla.alLeer(true);
    pantalla.elegir(false);
    await calma();
    expect(mantener).toHaveBeenLastCalledWith(false);

    const otroDia = new PantallaEncendida(mantener);
    otroDia.alLeer(true);
    await calma();
    expect(mantener).toHaveBeenLastCalledWith(false);
    otroDia.elegir(true);
    await calma();
    expect(mantener).toHaveBeenLastCalledWith(true);
  });

  it("elegirla en la biblioteca no la enciende todavía", async () => {
    const mantener = vi.fn(async (_: boolean) => {});
    new PantallaEncendida(mantener).elegir(true);
    await calma();
    expect(mantener).toHaveBeenLastCalledWith(false);
  });

  it("un aviso lento o fallido no se cruza con el siguiente", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const llegaron: boolean[] = [];
    const pantalla = new PantallaEncendida(async encendida => {
      if (encendida) await calma();
      llegaron.push(encendida);
      if (encendida) throw new Error("falló");
    });
    pantalla.alLeer(true);
    pantalla.alLeer(false);
    await calma();
    await calma();
    await calma();
    expect(llegaron).toEqual([true, false]);
  });
});
